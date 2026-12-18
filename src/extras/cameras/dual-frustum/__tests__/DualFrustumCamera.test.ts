import { getApp, renderFrame } from '@test-utils';
import type { Renderer } from 'pixi.js';
import { describe, expect, it } from 'vitest';

import { RenderPassBit } from '~/core/render-passes/RenderPass';
import { DualFrustumCamera } from '~/extras/cameras/dual-frustum/DualFrustumCamera';
import { CubeGeometry } from '~/geometry/CubeGeometry';
import { FlatMaterial } from '~/materials/flat/FlatMaterial';
import { Material3D } from '~/materials/pbr/Material3D';
import { Vector3 } from '~/math/vector/Vector3';
import { Camera3D } from '~/scene/cameras/Camera3D';
import { AmbientLight } from '~/scene/lights/AmbientLight';
import { DirectionalLight } from '~/scene/lights/DirectionalLight';
import { Mesh3D } from '~/scene/Mesh3D';
import { View3D } from '~/scene/View3D';

const WIDTH = 320;
const HEIGHT = 180;

interface Built {
  view: View3D;
  rig: DualFrustumCamera;
  sun: DirectionalLight;
}

function build(options: { planeFog: boolean }): Built {
  const view = new View3D({ width: WIDTH, height: HEIGHT, background: 0x9cb2d6 });
  const ground = new Mesh3D({
    geometry: new CubeGeometry({ width: 4000, height: 1, depth: 4000 }),
    material: new Material3D({ baseColor: 0x8a9a6a, roughness: 1, metallic: 0 }),
  });
  ground.position.set(0, -0.5, 0);

  const pillar = new Mesh3D({
    geometry: new CubeGeometry({ width: 2, height: 10, depth: 2 }),
    material: new Material3D({ baseColor: 0x6a5a4a, roughness: 1, metallic: 0 }),
  });
  pillar.position.set(-14, 5, -22);

  const sun = new DirectionalLight({
    intensity: 3,
    castShadow: true,
    shadow: { cascades: 3, maxDistance: 400 },
  });
  sun.position.set(10, 20, 0);
  sun.lookAt({ x: 0, y: 0, z: 0 });

  view.root.addChild(ground, pillar, sun, new AmbientLight({ intensity: 0.6 }));

  const rig = new DualFrustumCamera({ view, shadowLight: sun });
  rig.target = { x: 0, y: 20, z: 0 };
  rig.update();

  view.fog = {
    type: 'exponential',
    color: 0x9cb2d6,
    density: 0.004,
    depthPlane: options.planeFog ? rig.fogPlane : undefined,
  };

  return { view, rig, sun };
}

function luminance(pixels: Uint8ClampedArray, x: number, y: number): number {
  const i = (Math.round(y) * WIDTH + Math.round(x)) * 4;

  return 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
}

function toPixel(view: View3D, rig: DualFrustumCamera, p: { x: number; y: number; z: number }): [number, number] {
  const camera = rig.orthographic;
  const ndc = new Vector3(p.x, p.y, p.z).applyMatrix4(camera.viewProjection);

  return [((ndc.x + 1) / 2) * view.width, ((1 - ndc.y) / 2) * view.height];
}

function largestRowStep(pixels: Uint8ClampedArray, firstRow: number): { step: number; row: number } {
  const x = WIDTH / 2;
  let step = 0;
  let row = -1;

  for (let y = firstRow; y < HEIGHT - 1; y++) {
    const d = Math.abs(luminance(pixels, x, y + 1) - luminance(pixels, x, y));
    if (d > step) {
      step = d;
      row = y;
    }
  }

  return { step, row };
}

for (const preference of ['webgpu', 'webgl'] as const) {
  describe(`DualFrustumCamera (${preference})`, () => {
    it('renders transmission and blended refraction in front of the split', async () => {
      const app = await getApp<Renderer>({
        id: `dual-frustum-glass-${preference}`,
        appOptions: { preference, width: WIDTH, height: HEIGHT, antialias: false, useBackBuffer: true },
      });

      try {
        expect(app.renderer.name).toBe(preference);
        const view = new View3D({ width: WIDTH, height: HEIGHT, background: 0x000000 });
        const rig = new DualFrustumCamera({ view, pitch: 0, splitOffset: 0, orthoHeight: 18 });

        app.stage.addChild(view);
        const geometry = new CubeGeometry({ width: 2, height: 2, depth: 2 });

        for (const [x, pass] of [
          [-3, RenderPassBit.TRANSMISSION],
          [3, RenderPassBit.BLENDED_REFRACTION],
        ] as const) {
          const material = new FlatMaterial({ baseColor: 0xffffff });

          material._passBit = pass;
          view.root.addChild(new Mesh3D({ geometry, material, position: { x, y: 0, z: 3 } }));
        }
        const pixels = await renderFrame(app);

        expect(luminance(pixels, 130, 90)).toBeGreaterThan(200);
        expect(luminance(pixels, 190, 90)).toBeGreaterThan(200);
        expect(luminance(pixels, 160, 90)).toBe(0);
        rig.destroy();
      } finally {
        app.destroy();
      }
    });

    it('keeps a moving cube continuous as it crosses the split in both directions', async () => {
      const app = await getApp<Renderer>({
        id: `dual-frustum-crossing-${preference}`,
        appOptions: { preference, width: WIDTH, height: HEIGHT, antialias: false },
      });

      try {
        expect(app.renderer.name).toBe(preference);
        const view = new View3D({ width: WIDTH, height: HEIGHT, background: 0x000000 });
        const rig = new DualFrustumCamera({ view, pitch: 0, splitOffset: 0, orthoHeight: 18, fov: Math.PI / 2 });
        const cube = new Mesh3D({
          geometry: new CubeGeometry({ width: 2, height: 2, depth: 2 }),
          material: new FlatMaterial({ baseColor: 0xffffff }),
        });

        app.stage.addChild(view);
        view.root.addChild(cube);
        for (const z of [2, 1, 0.5, 0, -0.5, -1, -2, -1, 0, 1, 2]) {
          cube.position.set(3, 0, z);
          rig.update();
          const pixels = await renderFrame(app);
          const project = (x: number, depth: number) => WIDTH / 2 + (10 * x * 9) / (9 + Math.max(0, -depth));
          const first = project(2, z - 1);
          const last = project(4, z + 1);
          const lit: number[] = [];

          for (let x = 0; x < WIDTH; x++) {
            if (luminance(pixels, x, HEIGHT / 2) > 128) lit.push(x);
          }
          expect(lit.length).toBeGreaterThan(0);
          expect(lit.at(-1)! - lit[0] + 1).toBe(lit.length);
          expect(Math.abs(lit[0] - first)).toBeLessThanOrEqual(1);
          expect(Math.abs(lit.at(-1)! + 1 - last)).toBeLessThanOrEqual(1);
        }
        rig.destroy();
      } finally {
        app.destroy();
      }
    });

    it('draws the ground continuously across the shared plane, with fog and shadows', async () => {
      const app = await getApp<Renderer>({
        id: `dual-frustum-seam-${preference}`,
        appOptions: { preference, width: WIDTH, height: HEIGHT, antialias: false },
      });

      try {
        const { view, rig } = build({ planeFog: true });
        app.stage.addChild(view);
        await renderFrame(app);
        const pixels = await renderFrame(app);

        const s = rig.state;
        const seamGround = new Vector3().copyFrom(s.splitCenter);
        const down = s.up.y !== 0 ? seamGround.y / s.up.y : 0;
        seamGround.addScaledVector(s.up, -down);
        const [, seamRow] = toPixel(view, rig, seamGround);

        expect(seamRow).toBeGreaterThan(8);
        expect(seamRow).toBeLessThan(HEIGHT - 8);

        const { step } = largestRowStep(pixels, Math.max(0, Math.floor(seamRow) - 20));

        expect(step).toBeLessThan(4);
      } finally {
        app.destroy();
      }
    });

    it('fogs each camera by its own depth without a fog plane, which the plane fixes', async () => {
      const app = await getApp<Renderer>({
        id: `dual-frustum-fog-control-${preference}`,
        appOptions: { preference, width: WIDTH, height: HEIGHT, antialias: false },
      });

      try {
        const { view, rig } = build({ planeFog: false });
        view.fog = { type: 'exponential', color: 0x9cb2d6, density: 0.02 };
        app.stage.addChild(view);
        await renderFrame(app);
        const without = largestRowStep(await renderFrame(app), 0);

        view.fog = { type: 'exponential', color: 0x9cb2d6, density: 0.02, depthPlane: rig.fogPlane };
        await renderFrame(app);
        const withPlane = largestRowStep(await renderFrame(app), 0);

        expect(without.step).toBeGreaterThan(10);
        expect(withPlane.step).toBeLessThan(without.step / 3);
      } finally {
        app.destroy();
      }
    });

    it('takes the foreground shadow from the cascade fitted to the orthographic camera', async () => {
      const app = await getApp<Renderer>({
        id: `dual-frustum-shadow-${preference}`,
        appOptions: { preference, width: WIDTH, height: HEIGHT, antialias: false },
      });

      try {
        const { view, rig } = build({ planeFog: true });
        app.stage.addChild(view);
        await renderFrame(app);
        const pixels = await renderFrame(app);

        const shaded = toPixel(view, rig, { x: -18, y: 0, z: -22 });
        const lit = toPixel(view, rig, { x: -18, y: 0, z: -16 });

        expect(luminance(pixels, ...shaded)).toBeLessThan(luminance(pixels, ...lit) * 0.8);
      } finally {
        app.destroy();
      }
    });

    it('fits the first cascade around the whole orthographic frustum and picks cascades by the perspective depth', async () => {
      const app = await getApp<Renderer>({
        id: `dual-frustum-cascades-${preference}`,
        appOptions: { preference, width: WIDTH, height: HEIGHT, antialias: false },
      });

      try {
        const { view, rig, sun } = build({ planeFog: true });
        app.stage.addChild(view);
        await renderFrame(app);

        const cascades = sun._gpuShadowData!.cascades!;
        const s = rig.state;
        const halfW = s.orthoWidth / 2;
        const halfH = s.orthoHeight / 2;

        for (const d of [s.orthoNear, s.orthoFar]) {
          for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
              const corner = new Vector3()
                .copyFrom(s.orthoPosition)
                .addScaledVector(s.forward, d)
                .addScaledVector(s.right, sx * halfW)
                .addScaledVector(s.up, sy * halfH)
                .applyMatrix4(cascades[0].cameraData.viewProjection);

              expect(Math.abs(corner.x)).toBeLessThanOrEqual(1);
              expect(Math.abs(corner.y)).toBeLessThanOrEqual(1);
            }
          }
        }

        const splits = cascades[0].splits!;
        const plane = cascades[1].depthPlane!;
        expect(splits[0]).toBeCloseTo(rig.perspective.near, 5);
        expect(plane[0]).toBeCloseTo(s.forward.x, 5);
        expect(plane[1]).toBeCloseTo(s.forward.y, 5);
        expect(plane[2]).toBeCloseTo(s.forward.z, 5);
        expect(plane[3]).toBeCloseTo(-s.forward.dot(s.perspectivePosition), 3);
      } finally {
        app.destroy();
      }
    });

    it('tracks a portrait resize and restores authored cascade cameras on light changes', () => {
      const view = new View3D({ width: WIDTH, height: HEIGHT });
      const sun = new DirectionalLight();
      const original = view.camera;
      const near = new Camera3D();

      sun.shadow.camera = original;
      sun.shadow.nearCamera = near;
      const rig = new DualFrustumCamera({ view, shadowLight: sun });

      expect(sun.shadow.nearCamera).toBe(rig.orthographic);
      view.setSize(HEIGHT, WIDTH);
      rig.shadowLight = undefined;
      rig.update();
      expect(rig.state.orthoWidth / rig.state.orthoHeight).toBeCloseTo(HEIGHT / WIDTH);
      expect(sun.shadow.camera).toBe(original);
      expect(sun.shadow.nearCamera).toBe(near);
      rig.shadowLight = sun;
      rig.mode = 'perspective';
      rig.update();
      expect(sun.shadow.nearCamera).toBeUndefined();
      rig.destroy();
      expect(sun.shadow.camera).toBe(original);
      expect(sun.shadow.nearCamera).toBe(near);
    });

    it('restores the previous camera only while the rig owns the view', () => {
      const view = new View3D({ width: WIDTH, height: HEIGHT });
      const original = view.camera;
      const rig = new DualFrustumCamera({ view });

      rig.destroy();
      expect(view.camera).toBe(original);
      const next = new DualFrustumCamera({ view });
      const replacement = new Camera3D();

      view.camera = replacement;
      next.destroy();
      expect(view.camera).toBe(replacement);
    });

    it('switches the view camera and the foreground pass with the mode', () => {
      const { view, rig } = build({ planeFog: true });

      expect(view.camera).toBe(rig.perspective);
      expect(rig.pass.enabled).toBe(true);

      rig.mode = 'orthographic';
      rig.update();
      expect(view.camera).toBe(rig.orthographic);
      expect(rig.pass.enabled).toBe(false);
      expect(rig.orthographic.far).toBe(rig.params.far);

      rig.mode = 'perspective';
      rig.update();
      expect(view.camera).toBe(rig.perspective);
      expect(rig.pass.enabled).toBe(false);

      rig.destroy();
      expect(view.passes.includes(rig.pass)).toBe(false);
    });
  });
}
