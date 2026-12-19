import { getApp, renderFrame } from '@test-utils';
import type { Renderer } from 'pixi.js';
import { describe, expect, it } from 'vitest';

import { createLightingBit } from '~/core/shader/createLightingBit';
import type { CreateLightingBitOptions } from '~/core/shader/createLightingBit';
import { PlaneGeometry } from '~/geometry/PlaneGeometry';
import { BaseMaterial3D } from '~/materials/BaseMaterial3D';
import { PointLight } from '~/scene/lights/PointLight';
import { Mesh3D } from '~/scene/Mesh3D';
import { View3D } from '~/scene/View3D';

const SIZE = 32;

type PerLight = CreateLightingBitOptions['perLight'];

function lightingBit(name: string, perLight: PerLight, extra: Partial<CreateLightingBitOptions> = {}) {
  return createLightingBit({
    name,
    preLighting: { gpu: 'var lit = 0.0;', gl: 'float lit = 0.0;' },
    perLight,
    postLighting: { gpu: 'finalColor = vec3<f32>(lit);', gl: 'finalColor = vec3(lit);' },
    ...extra,
  });
}

async function centreRedOfPlaneFacingCamera(
  preference: 'webgl' | 'webgpu',
  id: string,
  bit: ReturnType<typeof createLightingBit>,
  light: PointLight,
) {
  const app = await getApp<Renderer>({
    id: `${id}-${preference}`,
    appOptions: { preference, width: SIZE, height: SIZE, backgroundColor: 0x000000 },
  });

  try {
    expect(app.renderer.name, 'the renderer the test actually got').toBe(preference);
    const view = new View3D({ width: SIZE, height: SIZE });
    app.stage.addChild(view);
    view.root.addChild(
      new Mesh3D({
        geometry: new PlaneGeometry({ width: 4, height: 4 }),
        material: new BaseMaterial3D({ descriptor: { bitsGpu: [bit], bitsGl: [bit] } }),
      }),
      light,
    );
    view.camera.position.set(0, 0, 3);

    const pixels = await renderFrame(app);
    const centre = ((SIZE / 2) * SIZE + SIZE / 2) * 4;

    return pixels[centre];
  } finally {
    app.destroy();
  }
}

const countLight: PerLight = { gpu: 'lit += 1.0;', gl: 'lit += 1.0;' };
const wrapLight: PerLight = { gpu: 'lit += 1.0 + 0.5 * nDotLSigned;', gl: 'lit += 1.0 + 0.5 * nDotLSigned;' };
const attenuationLight: PerLight = { gpu: 'lit += attenuation;', gl: 'lit += attenuation;' };

const frontFacing = lightingBit('optionsFrontFacingOnly', countLight);
const backFacing = lightingBit('optionsBackFacing', wrapLight, { backFacingLights: true });
const quarterFalloff = lightingBit('optionsQuarterFalloff', attenuationLight, {
  distanceFalloff: { gpu: 'attenuation = 0.25;', gl: 'attenuation = 0.25;' },
});

for (const preference of ['webgl', 'webgpu'] as const) {
  describe(`createLightingBit options on ${preference}`, () => {
    it('skips a light behind the surface by default', async () => {
      const red = await centreRedOfPlaneFacingCamera(
        preference,
        'lighting-front-only',
        frontFacing,
        new PointLight({ intensity: 1, position: { x: 0, y: 0, z: -1 } }),
      );

      expect(red, 'perLight never ran for the light behind the plane').toBeLessThan(5);
    });

    it('runs perLight for a light behind the surface with backFacingLights, giving the signed cosine', async () => {
      const red = await centreRedOfPlaneFacingCamera(
        preference,
        'lighting-back-facing',
        backFacing,
        new PointLight({ intensity: 1, position: { x: 0, y: 0, z: -1 } }),
      );

      expect(red, 'perLight ran with nDotLSigned = -1').toBeGreaterThan(100);
      expect(red, 'nDotLSigned was negative, not clamped to 0').toBeLessThan(220);
    });

    it('uses distanceFalloff in place of the inverse-square falloff', async () => {
      const red = await centreRedOfPlaneFacingCamera(
        preference,
        'lighting-falloff',
        quarterFalloff,
        new PointLight({ intensity: 1, position: { x: 0, y: 0, z: 1 } }),
      );

      expect(red, 'attenuation came from the snippet (0.25), not inverse-square (1)').toBeGreaterThan(40);
      expect(red).toBeLessThan(160);
    });

    it('still stops a ranged light at its range with distanceFalloff', async () => {
      const red = await centreRedOfPlaneFacingCamera(
        preference,
        'lighting-falloff-range',
        quarterFalloff,
        new PointLight({ intensity: 1, range: 0.5, position: { x: 0, y: 0, z: 1 } }),
      );

      expect(red, 'the plane is outside the light range').toBeLessThan(5);
    });
  });
}
