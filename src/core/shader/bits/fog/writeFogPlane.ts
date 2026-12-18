import type { Fog } from '../../../../scene/View3D';

/**
 * Writes `fog.depthPlane` into the `uFogPlane` lanes the fog bits read, or a zero normal, which measures fog from the
 * camera drawing each pass
 * @internal
 */
export function writeFogPlane(fog: Fog, out: Float32Array): void {
  const plane = fog.depthPlane;

  if (!plane) {
    out[0] = out[1] = out[2] = out[3] = 0;

    return;
  }

  out[0] = plane.normal.x;
  out[1] = plane.normal.y;
  out[2] = plane.normal.z;
  out[3] = plane.constant;
}
