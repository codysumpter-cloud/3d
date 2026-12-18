import { describe, expect, it } from 'vitest';

import { computeDualFrustum, DualFrustumState } from '~/extras/cameras/dual-frustum/computeDualFrustum';
import type { DualFrustumParams } from '~/extras/cameras/dual-frustum/computeDualFrustum';
import { DualFrustumCamera } from '~/extras/cameras/dual-frustum/DualFrustumCamera';
import { Matrix4 } from '~/math/matrix/Matrix4';
import { Vector3 } from '~/math/vector/Vector3';
import { Camera3D } from '~/scene/cameras/Camera3D';

const deg = (d: number): number => (d * Math.PI) / 180;

function params(overrides: Partial<DualFrustumParams> = {}): DualFrustumParams {
  return { ...DualFrustumCamera.defaultParams, target: { x: 12.3, y: 40.7, z: -88.1 }, ...overrides };
}

function planeCorners(s: DualFrustumState, eye: Vector3, distance: number, halfW: number, halfH: number): Vector3[] {
  const out: Vector3[] = [];
  for (const sy of [-1, 1]) {
    for (const sx of [-1, 1]) {
      out.push(
        new Vector3(
          eye.x + s.forward.x * distance + s.right.x * sx * halfW + s.up.x * sy * halfH,
          eye.y + s.forward.y * distance + s.right.y * sx * halfW + s.up.y * sy * halfH,
          eye.z + s.forward.z * distance + s.right.z * sx * halfW + s.up.z * sy * halfH,
        ),
      );
    }
  }

  return out;
}

function cameraFor(s: DualFrustumState, mode: 'orthographic' | 'perspective', p: DualFrustumParams): Camera3D {
  const camera = new Camera3D({ mode });
  const R = s.right;
  const U = s.up;
  const F = s.forward;
  const basis = new Matrix4().set(R.x, U.x, -F.x, 0, R.y, U.y, -F.y, 0, R.z, U.z, -F.z, 0, 0, 0, 0, 1);

  camera.quaternion.setFromRotationMatrix(basis);
  if (mode === 'orthographic') {
    camera.position.copyFrom(s.orthoPosition);
    camera.orthographicSize = s.orthoWidth / 2;
    camera.near = s.orthoNear;
    camera.far = s.orthoFar;
  } else {
    camera.position.copyFrom(s.perspectivePosition);
    camera.fov = (p.fov * 180) / Math.PI;
    camera.near = s.perspectiveClipNear;
    camera.far = s.perspectiveFar;
  }
  camera.updateLocalTransform();
  camera.worldTransform.copyFrom(camera.localTransform);
  camera.view.getInverse(camera.worldTransform);
  camera.computeProjection(p.aspect, camera.projection);
  camera.viewProjection.multiplyMatrices(camera.projection, camera.view);

  return camera;
}

function ndc(camera: Camera3D, p: Vector3): Vector3 {
  return p.clone().applyMatrix4(camera.viewProjection);
}

describe('computeDualFrustum', () => {
  for (const [label, yaw, pitch] of [
    ['default view', 0, -27],
    ['orbited', 137, -27],
    ['steep', -61, -58],
    ['level', 250, -4],
  ] as const) {
    it(`builds an orthonormal shared basis (${label})`, () => {
      const s = computeDualFrustum(params({ yaw: deg(yaw), pitch: deg(pitch) }), new DualFrustumState());

      expect(s.forward.magnitude()).toBeCloseTo(1, 12);
      expect(s.right.magnitude()).toBeCloseTo(1, 12);
      expect(s.up.magnitude()).toBeCloseTo(1, 12);
      expect(s.forward.dot(s.right)).toBeCloseTo(0, 12);
      expect(s.forward.dot(s.up)).toBeCloseTo(0, 12);
      expect(s.right.dot(s.up)).toBeCloseTo(0, 12);
      expect(s.right.clone().cross(s.up).dot(s.forward)).toBeCloseTo(-1, 12);
    });

    it(`places the cameras by the spec formulas (${label})`, () => {
      const p = params({ yaw: deg(yaw), pitch: deg(pitch) });
      const s = computeDualFrustum(p, new DualFrustumState());
      const T = s.target;
      const F = s.forward;
      const pn = p.orthoHeight / 2 / Math.tan(p.fov / 2);

      expect(s.orthoWidth).toBeCloseTo(p.orthoHeight * p.aspect, 12);
      expect(s.orthoPosition.distanceTo(T.clone().add(F.clone().multiplyScalar(-p.orthoDistance)))).toBeLessThan(1e-9);
      expect(s.splitCenter.distanceTo(T.clone().add(F.clone().multiplyScalar(p.splitOffset)))).toBeLessThan(1e-9);
      expect(s.orthoFar).toBeCloseTo(p.orthoDistance + p.splitOffset, 12);
      expect(s.perspectiveNear).toBeCloseTo(pn, 12);
      expect(s.perspectivePosition.distanceTo(s.splitCenter.clone().add(F.clone().multiplyScalar(-pn)))).toBeLessThan(
        1e-9,
      );
      expect(s.perspectiveClipNear).toBeCloseTo(pn - p.seamGuard, 12);
    });

    it(`makes the plane corners of both frustums coincide (${label})`, () => {
      const p = params({ yaw: deg(yaw), pitch: deg(pitch) });
      const s = computeDualFrustum(p, new DualFrustumState());
      const halfW = s.orthoWidth / 2;
      const halfH = s.orthoHeight / 2;
      const orthoFar = planeCorners(s, s.orthoPosition, s.orthoFar, halfW, halfH);
      const tanY = Math.tan(p.fov / 2);
      const perspPlane = planeCorners(
        s,
        s.perspectivePosition,
        s.perspectiveNear,
        s.perspectiveNear * tanY * p.aspect,
        s.perspectiveNear * tanY,
      );

      for (let i = 0; i < 4; i++) expect(orthoFar[i].distanceTo(perspPlane[i])).toBeLessThan(1e-9);
    });

    it(`projects every point of the shared plane to the same pixel from both cameras (${label})`, () => {
      const p = params({ yaw: deg(yaw), pitch: deg(pitch) });
      const s = computeDualFrustum(p, new DualFrustumState());
      const ortho = cameraFor(s, 'orthographic', p);
      const persp = cameraFor(s, 'perspective', p);

      for (const [u, v] of [
        [0, 0],
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
        [0.37, -0.81],
      ]) {
        const point = s.splitCenter
          .clone()
          .add(s.right.clone().multiplyScalar((u * s.orthoWidth) / 2))
          .add(s.up.clone().multiplyScalar((v * s.orthoHeight) / 2));
        const a = ndc(ortho, point);
        const b = ndc(persp, point);

        expect(a.x).toBeCloseTo(u, 4);
        expect(a.y).toBeCloseTo(v, 4);
        expect(b.x).toBeCloseTo(u, 4);
        expect(b.y).toBeCloseTo(v, 4);
        expect(a.z).toBeCloseTo(1, 4);
      }
    });
  }

  it('keeps the screen position continuous across the plane, with a bounded change in scale rate', () => {
    const p = params();
    const s = computeDualFrustum(p, new DualFrustumState());
    const ortho = cameraFor(s, 'orthographic', p);
    const persp = cameraFor(s, 'perspective', p);
    const offAxis = s.right
      .clone()
      .multiplyScalar(s.orthoWidth * 0.4)
      .add(s.up.clone().multiplyScalar(s.orthoHeight * 0.3));
    const at = (d: number): Vector3 => s.splitCenter.clone().add(offAxis).add(s.forward.clone().multiplyScalar(d));
    const eps = 1e-3;

    const before = ndc(ortho, at(-eps));
    const after = ndc(persp, at(eps));

    expect(after.x - before.x).toBeCloseTo(0, 3);
    expect(after.y - before.y).toBeCloseTo(0, 3);

    const orthoRate = (ndc(ortho, at(-1)).x - ndc(ortho, at(-2)).x) / 1;
    const perspRate = (ndc(persp, at(2)).x - ndc(persp, at(1)).x) / 1;
    const expected = -ndc(persp, at(0)).x / s.perspectiveNear;

    expect(orthoRate).toBeCloseTo(0, 9);
    expect(perspRate).toBeCloseTo(expected, 2);
    expect(Math.abs(perspRate)).toBeLessThan(1 / s.perspectiveNear);
  });

  it('snaps the target to whole pixels and moves both cameras by the same amount', () => {
    const grid = { width: 427, height: 240 };
    const smooth = computeDualFrustum(params(), new DualFrustumState());
    const snapped = computeDualFrustum(params({ pixelGrid: grid }), new DualFrustumState());
    const texelX = snapped.orthoWidth / grid.width;
    const texelY = snapped.orthoHeight / grid.height;
    const r = snapped.target.dot(snapped.right) / texelX;
    const u = snapped.target.dot(snapped.up) / texelY;

    expect(Math.abs(r - Math.round(r))).toBeLessThan(1e-6);
    expect(Math.abs(u - Math.round(u))).toBeLessThan(1e-6);
    expect(snapped.target.clone().subtract(smooth.target).dot(snapped.forward)).toBeCloseTo(0, 9);

    const shiftOrtho = snapped.orthoPosition.clone().subtract(smooth.orthoPosition);
    const shiftPersp = snapped.perspectivePosition.clone().subtract(smooth.perspectivePosition);

    expect(shiftOrtho.distanceTo(shiftPersp)).toBeLessThan(1e-9);
  });

  it('extends the orthographic camera to the far distance in orthographic mode', () => {
    const s = computeDualFrustum(params({ mode: 'orthographic' }), new DualFrustumState());

    expect(s.orthoFar).toBe(DualFrustumCamera.defaultParams.far);
  });

  it('pulls the perspective camera back in perspective mode', () => {
    const p = params({ mode: 'perspective' });
    const s = computeDualFrustum(p, new DualFrustumState());
    const back = s.splitCenter.clone().subtract(s.perspectivePosition).dot(s.forward);

    expect(back).toBeCloseTo(Math.max(s.perspectiveNear, p.splitOffset + p.perspectiveBackoff), 9);
    expect(s.perspectiveClipNear).toBe(p.orthoNear);
  });
});
