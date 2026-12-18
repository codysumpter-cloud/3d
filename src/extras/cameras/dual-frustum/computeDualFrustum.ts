import type { PointData3D } from '../../../math/vector/PointData3D';
import { Vector3 } from '../../../math/vector/Vector3';

/**
 * How a {@link DualFrustumCamera} draws the scene
 *
 * - `'hybrid'`: an orthographic foreground up to the shared plane, and a perspective background
 *   from the shared plane to the far distance.
 * - `'orthographic'`: the orthographic camera alone, out to the far distance.
 * - `'perspective'`: the perspective camera alone, pulled back so the player stays in view.
 * @example
 * ```ts
 * rig.mode = debugToggle.checked ? 'orthographic' : 'hybrid';
 * ```
 * @category extras:camera
 * @standard
 */
export type DualFrustumMode = 'hybrid' | 'orthographic' | 'perspective';

/**
 * The picture size, in pixels, that {@link DualFrustumParams#pixelGrid} snaps the target to
 * @category extras:camera
 * @advanced
 */
export interface DualFrustumPixelGrid {
  /** Picture width in pixels */
  width: number;
  /** Picture height in pixels */
  height: number;
}

/**
 * The inputs of {@link computeDualFrustum}: where the rig looks and how its two frustums are shaped
 * @example
 * ```ts
 * const params: DualFrustumParams = { ...DualFrustumCamera.defaultParams, target: { x: 0, y: 0, z: 0 }, aspect: 16 / 9 };
 * ```
 * @category extras:camera
 * @advanced
 */
export interface DualFrustumParams {
  /** The point both cameras track, usually just above the player (T) */
  target: PointData3D;
  /** Turn around the world's up axis, in radians; 0 looks down -Z */
  yaw: number;
  /** Tilt, in radians; negative looks down */
  pitch: number;
  /** Full height of the orthographic view, in world units (H) */
  orthoHeight: number;
  /** Width over height of the picture (A) */
  aspect: number;
  /** Vertical field of view of the perspective camera, in radians (θ) */
  fov: number;
  /** How far ahead of the target, along the view, the shared plane lies (S) */
  splitOffset: number;
  /** How far behind the target the orthographic camera sits (D); it sets only what the near plane can clip */
  orthoDistance: number;
  /** The orthographic camera's near plane, in front of it */
  orthoNear: number;
  /** How far the picture reaches, in world units from the camera that draws the distance */
  far: number;
  /**
   * How far the perspective near plane sits in front of the shared plane, so a triangle on the plane leaves no crack;
   * the foreground draws over the overlap
   */
  seamGuard: number;
  /** In `'perspective'` mode, the least distance from the camera to the shared plane, beyond `splitOffset` */
  perspectiveBackoff: number;
  /** Which cameras draw; see {@link DualFrustumMode} */
  mode: DualFrustumMode;
  /**
   * Picture size in pixels for snapping the target to whole pixels across the view, or `null` to leave it smooth;
   * snapping keeps the pixel grid fixed to the world as the camera moves
   */
  pixelGrid: DualFrustumPixelGrid | null;
}

/**
 * What {@link computeDualFrustum} derives: the shared basis, each camera's placement and clip planes
 * @example
 * ```ts
 * const state = computeDualFrustum(params, new DualFrustumState());
 * console.log(state.perspectiveNear, state.orthoFar);
 * ```
 * @category extras:camera
 * @advanced
 */
export class DualFrustumState {
  /** Unit view direction shared by both cameras (F) */
  public readonly forward = new Vector3();
  /** Unit right axis shared by both cameras (R) */
  public readonly right = new Vector3();
  /** Unit up axis shared by both cameras (U) */
  public readonly up = new Vector3();
  /** The target after pixel snapping, which both cameras are placed from */
  public readonly target = new Vector3();
  /** Centre of the shared plane: `target + forward * splitOffset` */
  public readonly splitCenter = new Vector3();
  /** Where the orthographic camera sits */
  public readonly orthoPosition = new Vector3();
  /** Where the perspective camera sits */
  public readonly perspectivePosition = new Vector3();
  /** Full width of the orthographic view (W = H·A) */
  public orthoWidth = 0;
  /** Full height of the orthographic view (H) */
  public orthoHeight = 0;
  /** The orthographic camera's near plane */
  public orthoNear = 0;
  /** The orthographic camera's far plane: the shared plane in `'hybrid'` (D + S) */
  public orthoFar = 0;
  /** The distance at which the perspective frustum is exactly W by H: `(H / 2) / tan(θ / 2)` */
  public perspectiveNear = 0;
  /** The perspective camera's near clip plane, `perspectiveNear - seamGuard` in `'hybrid'` */
  public perspectiveClipNear = 0;
  /** The perspective camera's far plane */
  public perspectiveFar = 0;
  /** The orthographic camera's distance behind the target (D) */
  public orthoDistance = 0;
}

/**
 * Derives both cameras of a dual-frustum view from its parameters, without allocating
 *
 * In `'hybrid'` mode the orthographic camera sits at `T - F·D` and clips at `D + S`, the shared
 * plane through `T + F·S`. The perspective camera sits `(H / 2) / tan(θ / 2)` behind that plane,
 * the one distance at which its frustum is exactly the orthographic view's W by H, so the two
 * frustums meet with all four corners in common. With `pixelGrid`, the target first moves to the
 * nearest whole picture pixel along the right and up axes.
 * @param params - The rig's inputs.
 * @param out - Receives the result.
 * @returns `out`
 * @example
 * ```ts
 * const state = computeDualFrustum({ ...DualFrustumCamera.defaultParams, target: player.position }, new DualFrustumState());
 * ```
 * @category extras:camera
 * @advanced
 */
export function computeDualFrustum(params: DualFrustumParams, out: DualFrustumState): DualFrustumState {
  const cy = Math.cos(params.yaw);
  const sy = Math.sin(params.yaw);
  const cp = Math.cos(params.pitch);
  const sp = Math.sin(params.pitch);

  out.forward.set(-sy * cp, sp, -cy * cp);
  out.right.set(cy, 0, -sy);
  out.up.set(sy * sp, cp, cy * sp);

  const H = params.orthoHeight;
  const W = H * params.aspect;
  const target = out.target.copyFrom(params.target);
  const grid = params.pixelGrid;

  if (grid && grid.width > 0 && grid.height > 0) {
    const texelX = W / grid.width;
    const texelY = H / grid.height;
    const r = target.dot(out.right);
    const u = target.dot(out.up);
    const dr = Math.round(r / texelX) * texelX - r;
    const du = Math.round(u / texelY) * texelY - u;

    target.x += out.right.x * dr + out.up.x * du;
    target.y += out.right.y * dr + out.up.y * du;
    target.z += out.right.z * dr + out.up.z * du;
  }

  const F = out.forward;
  const S = params.splitOffset;
  const D = params.orthoDistance;
  const pn = (H * 0.5) / Math.tan(params.fov * 0.5);

  out.orthoWidth = W;
  out.orthoHeight = H;
  out.orthoDistance = D;
  out.perspectiveNear = pn;
  out.orthoNear = params.orthoNear;
  out.perspectiveFar = params.far;

  addScaled(target, F, S, out.splitCenter);
  addScaled(target, F, -D, out.orthoPosition);

  if (params.mode === 'perspective') {
    addScaled(out.splitCenter, F, -Math.max(pn, S + params.perspectiveBackoff), out.perspectivePosition);
    out.perspectiveClipNear = params.orthoNear;
    out.orthoFar = D + S;
  } else {
    addScaled(out.splitCenter, F, -pn, out.perspectivePosition);
    out.perspectiveClipNear = Math.max(1e-3, pn - params.seamGuard);
    out.orthoFar = params.mode === 'orthographic' ? params.far : D + S;
  }

  return out;
}

function addScaled(a: Vector3, b: Vector3, s: number, out: Vector3): void {
  out.set(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
}
