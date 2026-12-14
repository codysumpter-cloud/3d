/**
 * The pipe this example teaches: balls drawn as flat discs, which a fragment fetch shades as spheres
 *
 * Each ball is one disc turned to face the camera. The pipe draws the discs with a material's own shader, from
 * `renderer.material3d.compilePassShader`, and its bits add two pieces of code to that shader. The vertex `fetch`
 * builds the disc. The fragment `fetch` runs first at every pixel and writes `input.vNormal` and `input.vPosition`,
 * the normal and the world position that the material's code reads, so they are those of the sphere the disc stands
 * for. The material then lights the pixel and looks up its shadow as it does for a mesh.
 *
 * Only WebGPU has a fragment `fetch`, so on WebGL the discs stay flat. The fetch writes no depth: a pixel keeps the
 * disc's depth, so two balls that overlapped would meet along a straight line. Balls that only touch draw right.
 */

import { Box, DrawModeBit, RenderPassBit } from '@pixi/3d';
import type { BaseMaterial3D, DrawPipe, MaterialUser, PipeDrawOptions, RenderSession, ShaderBit } from '@pixi/3d';
import { BindGroup, Geometry, UniformGroup } from 'pixi.js';
import type { Shader, WebGLRenderer, WebGPURenderer } from 'pixi.js';

export interface BallPipeOptions {
  /** Every ball's centre in the world: x, y and z, one ball after another */
  centers: Float32Array;
  /** The radius every ball shares, in world units */
  radius: number;
  /** The material that shades the balls, as it would a mesh */
  material: BaseMaterial3D;
  /** Whether the shaders start with the fragment fetch; pass `false` on WebGL, which has none */
  fragmentFetch: boolean;
}

/** Sides of the disc. At 32 its straight edges stay within half a percent of the radius from a circle */
const DISC_SIDES = 32;

/** Balls that one material shades, each drawn as a single disc */
export class BallPipe implements DrawPipe, MaterialUser {
  /** `SHADED` is the opaque pass's mode and `DEPTH` is a shadow map's, so the balls cast shadows too */
  public readonly modes = DrawModeBit.SHADED | DrawModeBit.DEPTH;

  /** The box around every ball, which a directional light fits its shadow map to */
  public readonly bounds = new Box();

  private readonly _material: BaseMaterial3D;
  private readonly _geometry: Geometry;
  private readonly _bindGroup: BindGroup;
  private _fragmentFetch: boolean;

  /** One shader per pass, compiled on that pass's first draw */
  private _shaders: Partial<Record<number, Shader>> = {};

  constructor({ centers, radius, material, fragmentFetch }: BallPipeOptions) {
    this._material = material;
    this._fragmentFetch = fragmentFetch;

    // A fan of triangles round the disc's centre: the centre first, then the rim, in units of the radius.
    const disc = new Float32Array((DISC_SIDES + 1) * 2);
    const indices: number[] = [];

    for (let i = 0; i < DISC_SIDES; i++) {
      const angle = (i / DISC_SIDES) * Math.PI * 2;

      disc[(i + 1) * 2] = Math.cos(angle);
      disc[(i + 1) * 2 + 1] = Math.sin(angle);
      indices.push(0, i + 1, ((i + 1) % DISC_SIDES) + 1);
    }

    this._geometry = new Geometry({
      attributes: {
        aDisc: { buffer: disc, format: 'float32x2' },
        aBall: { buffer: centers, format: 'float32x3', instance: true },
      },
      indexBuffer: indices,
      instanceCount: centers.length / 3,
    });
    // The pipe's own values go in the group named `pipe`, the third of a material shader's groups.
    this._bindGroup = new BindGroup({ pipe: new UniformGroup({ uBallRadius: { value: radius, type: 'f32' } }) });

    for (let i = 0; i < centers.length; i += 3) {
      this.bounds.expandByPoint({ x: centers[i] - radius, y: centers[i + 1] - radius, z: centers[i + 2] - radius });
      this.bounds.expandByPoint({ x: centers[i] + radius, y: centers[i + 1] + radius, z: centers[i + 2] + radius });
    }
  }

  /** Whether the shaders have the fragment fetch. Without it the same discs draw flat */
  public get fragmentFetch(): boolean {
    return this._fragmentFetch;
  }

  public set fragmentFetch(value: boolean) {
    this._fragmentFetch = value;
    // The fetch is a bit of the shader, so the next draw of each pass compiles again with it or without it.
    this._shaders = {};
  }

  /** Joins the material's users, and gives the material its row in the renderer's store before the first frame */
  public init(renderer: WebGLRenderer | WebGPURenderer): void {
    this._material.users.add(this);
    renderer.material3d.materialStoreBuffer.register(this._material);
  }

  /** The balls are with the solid meshes, in the opaque pass, and in every shadow map */
  public hasDraws(passBit: number): boolean {
    return passBit === RenderPassBit.OPAQUE || passBit === RenderPassBit.SHADOW;
  }

  /** Every shaded and depth pass calls this, whatever `hasDraws` answered, so it checks the pass again */
  public draw(options: PipeDrawOptions, session: RenderSession): void {
    if (!this.hasDraws(options.passBit)) return;

    const materialSystem = session.renderer.material3d;
    const view3d = session.view3d;
    const pass = view3d.passByBit[options.passBit];
    // The pass picks the material's bits: all of them in the opaque pass, only those a depth needs in a shadow map.
    // The pipe's bits are in the shader either way.
    const shader = (this._shaders[options.passBit] ??= materialSystem.compilePassShader(
      this._material,
      pass,
      view3d,
      this._fragmentFetch ? SPHERE_BITS : DISC_BITS,
    ).shader);

    // Materials of one kind share a shader, so each draw binds its own material again.
    materialSystem.bindMaterial(shader, this._material);
    shader.groups[0] = session.globalBindGroup;
    shader.groups[1] = options.cameraData.bindGroup;
    shader.groups[2] = this._bindGroup;

    // A shadow map draws with its own state. The opaque pass has none, so the material's applies there.
    session.renderer.encoder.draw({
      geometry: this._geometry,
      shader,
      state: pass.descriptor?.state ?? this._material.state,
    });
  }

  /** How many shadow casters the pipe has, for the view's shadow fit */
  public renderableCount(passBit: number): number {
    return passBit === RenderPassBit.SHADOW ? 1 : 0;
  }

  /** Adds the balls to the box a directional light's shadow map covers */
  public renderableBounds(passBit: number, out: Box): void {
    if (passBit === RenderPassBit.SHADOW) out.union(this.bounds);
  }

  /** The view calls this when its fog, lights or shadows change, which changes the shader a material compiles to */
  public onShaderSettingsChanged(): void {
    this._shaders = {};
  }

  /** The material calls this when its own shader changes, such as when it gains a texture */
  public onMaterialShaderChanged(): void {
    this._shaders = {};
  }

  /** Empty: `hasDraws` picks the pipe's passes, whatever passes the material is in */
  public onMaterialPassesChanged(): void {}

  /** Leaves the material when the view lets go of the renderer; the next `init` joins it again */
  public unload(): void {
    this._material.users.delete(this);
    this._shaders = {};
  }
}

/**
 * The disc, in both languages. The vertex `fetch` sets `position` and `normal`, two of the locals the engine's vertex
 * stage goes on from, and passes the fragment stage `vBallAcross`: how far across the disc the pixel is, in radii and
 * in world axes. The rows of the view matrix are the camera's right, up and backward axes in the world, so the disc
 * faces whichever camera draws the pass, the view's or a shadow map's. The braces keep the fetch's names to itself.
 */
const ballBit: ShaderBit = {
  name: 'ball',
  attributes: { aDisc: 'float32x2', aBall: 'float32x3' },
  interStage: { vBallAcross: 'vec3<f32>' },
  bindings: { pipe: { uBallRadius: 'f32' } },
  gpu: {
    vertex: {
      fetch: /* wgsl */ `{
        let view = camera.uViewMatrix;
        let right = vec3<f32>(view[0].x, view[1].x, view[2].x);
        let up = vec3<f32>(view[0].y, view[1].y, view[2].y);
        let across = right * input.aDisc.x + up * input.aDisc.y;

        position = vec4<f32>(input.aBall + across * pipe.uBallRadius, 1.0);
        normal = vec3<f32>(view[0].z, view[1].z, view[2].z);
        output.vBallAcross = across;
      }`,
    },
  },
  gl: {
    vertex: {
      fetch: /* glsl */ `{
        vec3 right = vec3(uViewMatrix[0].x, uViewMatrix[1].x, uViewMatrix[2].x);
        vec3 up = vec3(uViewMatrix[0].y, uViewMatrix[1].y, uViewMatrix[2].y);
        vec3 across = right * aDisc.x + up * aDisc.y;

        position = vec4(aBall + across * uBallRadius, 1.0);
        normal = vec3(uViewMatrix[0].z, uViewMatrix[1].z, uViewMatrix[2].z);
        vBallAcross = across;
      }`,
    },
  },
};

/**
 * The sphere, on WebGPU only. A fragment `fetch` runs before any of the material's code and writes `input`, the
 * varyings that code reads. They arrive as the flat disc's: `vPosition` is the pixel's point on the disc and `vNormal`
 * points at the camera. A sphere bulges towards the camera by `sqrt(1 - across²)` radii at that point, so the fetch
 * moves the position out by the bulge and tilts the normal by how far across the pixel is. That treats the camera as
 * far away, which is close enough at this size.
 */
const ballFetchBit: ShaderBit = {
  name: 'ballFetch',
  gpu: {
    fragment: {
      fetch: /* wgsl */ `{
        let across = input.vBallAcross;
        let bulge = sqrt(max(1.0 - dot(across, across), 0.0));

        input.vPosition += input.vNormal * (bulge * pipe.uBallRadius);
        input.vNormal = across + input.vNormal * bulge;
      }`,
    },
  },
};

/** Built once, so a draw makes no array */
const DISC_BITS = [ballBit];
const SPHERE_BITS = [ballBit, ballFetchBit];
