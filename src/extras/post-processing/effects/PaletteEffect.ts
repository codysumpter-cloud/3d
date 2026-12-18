import { Color, definedProps, UniformGroup } from 'pixi.js';
import type { ColorSource } from 'pixi.js';

import { PostEffect } from '../../../post-processing/effects/PostEffect';
import type { EffectFragment, PostEffectOptions } from '../../../post-processing/effects/PostEffect';

/** Most colours one palette can hold; each is its own uniform, since effect uniforms can't be arrays */
const MAX_COLORS = 16;

/**
 * Constructor options for {@link PaletteEffect}
 * @example
 * ```ts
 * const options: PaletteEffectOptions = { palette: [0x423c44, 0x7f756a, 0x9b8e80], dither: 0.05 };
 * view3d.passes = [new PaletteEffect(options)];
 * ```
 * @category extras:post-processing
 * @standard
 */
export interface PaletteEffectOptions extends PostEffectOptions {
  /**
   * Colours every pixel is snapped to, at most 16; alpha is ignored
   * @default [0x000000, 0xffffff]
   * @example
   * ```ts
   * new PaletteEffect({ palette: ['#2b2a33', '#6b6470', '#c9bba0'] });
   * ```
   */
  palette?: ColorSource[];
  /**
   * How far the ordered (4x4 Bayer) dither pushes a pixel before it's matched, in display colour units;
   * 0 turns dithering off and gives flat bands
   * @default 0.04
   * @example
   * ```ts
   * new PaletteEffect({ palette, dither: 0 });
   * ```
   */
  dither?: number;
  /**
   * Saturation applied before matching: 0 matches by brightness alone, 1 keeps the picture's colour
   * @default 1
   * @example
   * ```ts
   * new PaletteEffect({ palette, saturation: 0.4 });
   * ```
   */
  saturation?: number;
}

function paletteUniforms(): Record<string, { value: Float32Array; type: 'vec4<f32>' }> {
  const out: Record<string, { value: Float32Array; type: 'vec4<f32>' }> = {
    uPaletteParams: { value: new Float32Array([2, 0.04, 1, 0]), type: 'vec4<f32>' },
  };
  for (let i = 0; i < MAX_COLORS; i++) out[`uPalette${i}`] = { value: new Float32Array(4), type: 'vec4<f32>' };
  return out;
}

function unrolledMatch(prefix: string): string {
  let code = '';
  for (let i = 0; i < MAX_COLORS; i++) code += `  paletteTry(${prefix}uPalette${i}, ${i}.0);\n`;
  return code;
}

const FRAGMENT: EffectFragment = {
  gpu: /* wgsl */ `
var<private> paletteBest: vec3<f32>;
var<private> paletteBestD: f32;
var<private> paletteSource: vec3<f32>;

fn paletteTry(entry: vec4<f32>, index: f32) {
  if (index >= fx.uPaletteParams.x) { return; }
  let d = entry.rgb - paletteSource;
  let dist = dot(d * d, vec3<f32>(0.299, 0.587, 0.114));
  if (dist < paletteBestD) {
    paletteBestD = dist;
    paletteBest = entry.rgb;
  }
}

fn effect(uv: vec2<f32>) -> vec4<f32> {
  let source = sampleColor(uv);
  let p = vec2<i32>(floor(uv / texel()));
  let a = (p.x ^ p.y) & 3;
  let y = p.y & 3;
  let bayer = f32(((a & 1) << 3u) | ((y & 1) << 2u) | (a & 2) | ((y & 2) >> 1u));
  let luma = dot(source.rgb, vec3<f32>(0.299, 0.587, 0.114));
  paletteSource = mix(vec3<f32>(luma), source.rgb, fx.uPaletteParams.z) + vec3<f32>(((bayer + 0.5) / 16.0 - 0.5) * fx.uPaletteParams.y);
  paletteBestD = 1e9;
  paletteBest = source.rgb;
${unrolledMatch('fx.')}
  return vec4<f32>(paletteBest * source.a, source.a);
}
`,
  gl: /* glsl */ `
vec3 paletteBest;
float paletteBestD;
vec3 paletteSource;

void paletteTry(vec4 entry, float index) {
  if (index >= uPaletteParams.x) return;
  vec3 d = entry.rgb - paletteSource;
  float dist = dot(d * d, vec3(0.299, 0.587, 0.114));
  if (dist < paletteBestD) {
    paletteBestD = dist;
    paletteBest = entry.rgb;
  }
}

vec4 effect(vec2 uv) {
  vec4 source = sampleColor(uv);
  ivec2 p = ivec2(floor(uv / texel()));
  int a = (p.x ^ p.y) & 3;
  int y = p.y & 3;
  float bayer = float(((a & 1) << 3) | ((y & 1) << 2) | (a & 2) | ((y & 2) >> 1));
  float luma = dot(source.rgb, vec3(0.299, 0.587, 0.114));
  paletteSource = mix(vec3(luma), source.rgb, uPaletteParams.z) + vec3(((bayer + 0.5) / 16.0 - 0.5) * uPaletteParams.y);
  paletteBestD = 1e9;
  paletteBest = source.rgb;
${unrolledMatch('')}
  return vec4(paletteBest * source.a, source.a);
}
`,
};

/**
 * Snaps every pixel of the finished picture to the nearest colour of a small palette, with optional
 * ordered dithering, for a limited-colour pixel-art look
 *
 * Matching weighs the channels by brightness, so a palette ordered from shadow to highlight keeps
 * the picture's lighting. The dither pattern is fixed to the pixel grid, so a still camera gives a
 * still image. Runs after the tone curve by default, on the colours the screen shows.
 * @example
 * ```ts
 * view.passes = [new PaletteEffect({ palette: [0x423c44, 0x555461, 0x7f756a, 0x9b8e80, 0x7b8297] })];
 * ```
 * @category extras:post-processing
 * @standard
 */
export class PaletteEffect extends PostEffect {
  /**
   * Defaults for every new `PaletteEffect`; an option passed as `undefined` keeps its default
   * @example
   * ```ts
   * PaletteEffect.defaultOptions.dither = 0;
   * ```
   */
  public static defaultOptions: PaletteEffectOptions = {
    stage: 'afterToneMapping',
    palette: [0x000000, 0xffffff],
    dither: 0.04,
    saturation: 1,
  };

  protected override readonly uniforms = new UniformGroup(paletteUniforms());

  protected readonly fragment: EffectFragment = FRAGMENT;

  private _palette: number[] = [];

  constructor(options: PaletteEffectOptions = {}) {
    const { palette, dither, saturation, ...rest } = { ...PaletteEffect.defaultOptions, ...definedProps(options) };

    super(rest);
    this.palette = palette!;
    this.dither = dither!;
    this.saturation = saturation!;
  }

  /**
   * Colours every pixel is snapped to, read back as hex numbers
   * @example
   * ```ts
   * effect.palette = ['#1d1b24', '#5c5566', '#b8aa90'];
   * ```
   */
  public get palette(): number[] {
    return this._palette;
  }

  /**
   * Sets the palette; colours past the 16th are dropped
   * @param value - Up to 16 colours; alpha is ignored.
   */
  public set palette(value: ColorSource[]) {
    const count = Math.min(value.length, MAX_COLORS);
    this._palette = [];
    for (let i = 0; i < count; i++) {
      const color = Color.shared.setValue(value[i]);
      this._palette.push(color.toNumber());
      const lanes = this.uniforms.uniforms[`uPalette${i}`];
      lanes[0] = color.red;
      lanes[1] = color.green;
      lanes[2] = color.blue;
      lanes[3] = 1;
    }
    this.uniforms.uniforms.uPaletteParams[0] = count;
    this.uniforms.update();
  }

  /**
   * Ordered-dither strength, in display colour units; 0 gives flat bands
   * @example
   * ```ts
   * effect.dither = 0.08;
   * ```
   */
  public get dither(): number {
    return this.uniforms.uniforms.uPaletteParams[1];
  }

  /**
   * Sets the ordered-dither strength
   * @param value - Push in display colour units; 0 turns dithering off.
   */
  public set dither(value: number) {
    this.writeLane(this.uniforms, 'uPaletteParams', 1, value);
  }

  /**
   * Saturation applied before matching; 0 matches by brightness alone
   * @example
   * ```ts
   * effect.saturation = 0.5;
   * ```
   */
  public get saturation(): number {
    return this.uniforms.uniforms.uPaletteParams[2];
  }

  /**
   * Sets the saturation applied before matching
   * @param value - 0 matches by brightness alone, 1 keeps the picture's colour.
   */
  public set saturation(value: number) {
    this.writeLane(this.uniforms, 'uPaletteParams', 2, value);
  }
}
