import { getApp, readCanvasPixels } from '@test-utils';
import type { Application, ColorSource, Renderer, WebGPURenderer } from 'pixi.js';
import { describe, expect, it } from 'vitest';

import { PaletteEffect } from '~/extras/post-processing/effects/PaletteEffect';
import { PlaneGeometry } from '~/geometry/PlaneGeometry';
import { FlatMaterial } from '~/materials/flat/FlatMaterial';
import { Mesh3D } from '~/scene/Mesh3D';
import { View3D } from '~/scene/View3D';

const SIZE = 64;

async function renderFill(
  preference: 'webgl' | 'webgpu',
  color: ColorSource,
  effect: PaletteEffect | null,
  label: string,
): Promise<Uint8ClampedArray> {
  const app: Application<Renderer> = await getApp<Renderer>({
    id: `palette-${preference}-${label}`,
    appOptions: { preference, width: SIZE, height: SIZE, resolution: 1, antialias: false, backgroundColor: 0x000000 },
  });

  try {
    expect(app.renderer.name).toBe(preference);

    const view3d = new View3D({
      width: SIZE,
      height: SIZE,
      toneMapping: 'none',
      composite: true,
      passes: effect ? [effect] : [],
    });
    view3d.camera.position.set(0, 0, 3);
    view3d.root.addChild(
      new Mesh3D({
        geometry: new PlaneGeometry({ width: 20, height: 20 }),
        material: new FlatMaterial({ baseColor: color }),
      }),
    );
    app.stage.addChild(view3d);

    const device = (app.renderer as WebGPURenderer).gpu?.device;
    device?.pushErrorScope('validation');
    app.render();
    const pixels = readCanvasPixels(app.canvas);
    const error = device ? await device.popErrorScope() : null;
    expect(error?.message ?? null).toBe(null);

    return pixels;
  } finally {
    app.destroy();
  }
}

function distinctColors(pixels: Uint8ClampedArray): Set<number> {
  const seen = new Set<number>();
  for (let i = 0; i < pixels.length; i += 4) seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
  return seen;
}

for (const preference of ['webgpu', 'webgl'] as const) {
  describe(`PaletteEffect (${preference})`, () => {
    it('snaps a colour to the nearest palette entry', async () => {
      const effect = new PaletteEffect({ palette: [0xff0000, 0x0000ff, 0x00ff00], dither: 0 });
      const pixels = await renderFill(preference, 0xc06060, effect, 'nearest');

      expect([...distinctColors(pixels)]).toEqual([0xff0000]);
    });

    it('matches by brightness alone at zero saturation', async () => {
      const effect = new PaletteEffect({ palette: [0x202020, 0xe0e0e0], dither: 0, saturation: 0 });
      const pixels = await renderFill(preference, 0x00e000, effect, 'luma');

      expect([...distinctColors(pixels)]).toEqual([0xe0e0e0]);
    });

    it('mixes the two nearest entries in a fixed pattern when dithering', async () => {
      const flat = await renderFill(
        preference,
        0x808080,
        new PaletteEffect({ palette: [0x000000, 0xffffff], dither: 0 }),
        'flat',
      );
      const dithered = await renderFill(
        preference,
        0x808080,
        new PaletteEffect({ palette: [0x000000, 0xffffff], dither: 0.5 }),
        'dither',
      );

      expect(distinctColors(flat).size).toBe(1);
      expect([...distinctColors(dithered)].sort((a, b) => a - b)).toEqual([0x000000, 0xffffff]);
      expect(dithered[0]).toBe(dithered[4 * 4]);
    });

    it('ignores colours past the sixteenth', async () => {
      const palette = Array.from({ length: 20 }, (_, i) => (i < 16 ? 0x000000 : 0xffffff));
      const effect = new PaletteEffect({ palette, dither: 0 });
      const pixels = await renderFill(preference, 0xffffff, effect, 'cap');

      expect(effect.palette).toHaveLength(16);
      expect([...distinctColors(pixels)]).toEqual([0x000000]);
    });
  });
}
