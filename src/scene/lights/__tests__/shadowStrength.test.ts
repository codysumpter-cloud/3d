import { getApp, readCanvasPixels } from '@test-utils';
import type { Renderer, WebGPURenderer } from 'pixi.js';
import { describe, expect, it } from 'vitest';

import { CubeGeometry } from '~/geometry/CubeGeometry';
import { PlaneGeometry } from '~/geometry/PlaneGeometry';
import { PhongMaterial } from '~/materials/phong/PhongMaterial';
import { DirectionalLight } from '~/scene/lights/DirectionalLight';
import { Mesh3D } from '~/scene/Mesh3D';
import { View3D } from '~/scene/View3D';

const SIZE = 64;

async function shadowedFloor(preference: 'webgl' | 'webgpu', strength: number | undefined): Promise<number> {
  const app = await getApp<Renderer>({
    id: `shadow-strength-${preference}-${strength}`,
    appOptions: { preference, width: SIZE, height: SIZE, resolution: 1, antialias: false },
  });

  try {
    expect(app.renderer.name).toBe(preference);

    const view3d = new View3D({ width: SIZE, height: SIZE, toneMapping: 'none', shadowFilter: 'hard' });
    app.stage.addChild(view3d);

    const material = new PhongMaterial({ baseColor: 0xffffff, specularStrength: 0 });
    const floor = new Mesh3D({ geometry: new PlaneGeometry({ width: 20, height: 20 }), material, receiveShadow: true });
    floor.rotation.x = -Math.PI / 2;
    const caster = new Mesh3D({
      geometry: new CubeGeometry({ width: 6, height: 0.5, depth: 6 }),
      material,
      castShadow: true,
    });
    caster.position.set(0, 4, 0);
    view3d.root.addChild(floor, caster);

    const sun = new DirectionalLight({
      intensity: 2,
      castShadow: true,
      shadow: strength === undefined ? {} : { strength },
    });
    sun.position.set(0, 10, 0.001);
    sun.lookAt({ x: 0, y: 0, z: 0 });
    view3d.root.addChild(sun);

    view3d.camera.position.set(0, 3, 0.001);
    view3d.camera.lookAt({ x: 0, y: 0, z: 0 });
    view3d.camera.fov = 30;

    const device = (app.renderer as WebGPURenderer).gpu?.device;
    device?.pushErrorScope('validation');
    app.render();
    const pixels = readCanvasPixels(app.canvas);
    const error = device ? await device.popErrorScope() : null;
    expect(error?.message ?? null).toBe(null);

    return pixels[((SIZE >> 1) * SIZE + (SIZE >> 1)) * 4];
  } finally {
    app.destroy();
  }
}

for (const preference of ['webgpu', 'webgl'] as const) {
  describe(`LightShadow.strength (${preference})`, () => {
    it('darkens a shadowed surface in proportion to strength, and full strength is the default', async () => {
      const none = await shadowedFloor(preference, 0);
      const half = await shadowedFloor(preference, 0.5);
      const full = await shadowedFloor(preference, 1);
      const byDefault = await shadowedFloor(preference, undefined);

      expect(full).toBeLessThan(half);
      expect(half).toBeLessThan(none);
      expect(byDefault).toBe(full);
    });
  });
}
