import { Matrix4 } from '../../../math/matrix/Matrix4';
import { Plane } from '../../../math/shapes/Plane';
import type { PointData3D } from '../../../math/vector/PointData3D';
import { Camera3D } from '../../../scene/cameras/Camera3D';
import type { DirectionalLight } from '../../../scene/lights/DirectionalLight';
import type { View3D } from '../../../scene/View3D';
import { computeDualFrustum, DualFrustumState } from './computeDualFrustum';
import type { DualFrustumMode, DualFrustumParams } from './computeDualFrustum';
import { DualFrustumPass } from './DualFrustumPass';

const _basis = new Matrix4();

/**
 * Constructor options for {@link DualFrustumCamera}; every field but `view` has a default
 * @example
 * ```ts
 * const rig = new DualFrustumCamera({ view, orthoHeight: 24, fov: (44 * Math.PI) / 180, splitOffset: 32 });
 * ```
 * @category extras:camera
 * @standard
 */
export interface DualFrustumCameraOptions extends Partial<Omit<DualFrustumParams, 'target' | 'aspect'>> {
  /**
   * The view the rig draws; its camera and passes are managed by the rig from then on
   * @example
   * ```ts
   * const rig = new DualFrustumCamera({ view });
   * ```
   */
  view: View3D;
  /**
   * Width over height of the picture, or `undefined` to take it from the view's size each update
   * @default undefined
   * @example
   * ```ts
   * const rig = new DualFrustumCamera({ view, aspect: 4 / 3 });
   * ```
   */
  aspect?: number;
  /**
   * A directional light whose cascaded shadow the rig fits to both cameras each update, so every
   * pixel takes its shadow from the same cascades whichever camera drew it; give the light
   * `shadow.cascades` of 2 or more
   * @default undefined
   * @example
   * ```ts
   * const rig = new DualFrustumCamera({ view, shadowLight: sun });
   * ```
   */
  shadowLight?: DirectionalLight;
}

/**
 * A camera rig that draws the near scene with an orthographic camera and the distance with a
 * perspective camera, joined at one shared plane
 *
 * Both cameras share one orientation. The orthographic camera draws everything from its near plane
 * to the shared plane `splitOffset` ahead of the target; the perspective camera sits exactly
 * where its frustum is the same size as the orthographic view at that plane, and draws from there
 * to `far`. The background draws first and keeps its colour; a {@link DualFrustumPass} then clears
 * depth and draws the foreground over it. The world stays one continuous scene: nothing is a sprite
 * or a scrolling layer, and a mesh crossing the plane is cut cleanly.
 *
 * Call {@link DualFrustumCamera#update} once per frame, after moving the target. It places both
 * cameras, switches the view's camera for the {@link DualFrustumMode}, moves
 * {@link DualFrustumCamera#fogPlane} to measure fog from the target along the view, which keeps fog
 * identical on both sides of the plane when assigned to the view's `fog.depthPlane`, and fits the
 * `shadowLight`'s cascades to both frustums.
 * @example
 * ```ts
 * const rig = new DualFrustumCamera({ view, shadowLight: sun, pixelGrid: { width: 427, height: 240 } });
 * view.fog = { type: 'exponential', density: 0.0017, depthPlane: rig.fogPlane };
 *
 * app.ticker.add(() => {
 *   rig.target = { x: player.x, y: player.y + 1.4, z: player.z };
 *   rig.update();
 * });
 * ```
 * @category extras:camera
 * @standard
 */
export class DualFrustumCamera {
  /**
   * The defaults every new rig starts from
   * @example
   * ```ts
   * DualFrustumCamera.defaultParams.splitOffset = 24;
   * ```
   */
  public static defaultParams: Omit<DualFrustumParams, 'target'> = {
    yaw: 0,
    pitch: (-27 * Math.PI) / 180,
    orthoHeight: 24,
    aspect: 16 / 9,
    fov: (44 * Math.PI) / 180,
    splitOffset: 32,
    orthoDistance: 108,
    orthoNear: 0.5,
    far: 2900,
    seamGuard: 0.04,
    perspectiveBackoff: 22,
    mode: 'hybrid',
    pixelGrid: null,
  };

  /**
   * The camera that draws the foreground
   * @example
   * ```ts
   * rig.orthographic.near = 0.25;
   * ```
   */
  public readonly orthographic: Camera3D;
  /**
   * The camera that draws the distance
   * @example
   * ```ts
   * const sky = new Mesh3D({ geometry, material }); sky.position.copyFrom(rig.perspective.position);
   * ```
   */
  public readonly perspective: Camera3D;
  /**
   * The pass that draws the foreground over the background
   * @example
   * ```ts
   * console.log(rig.pass.enabled);
   * ```
   */
  public readonly pass: DualFrustumPass;
  /**
   * The rig's inputs; change any field, then call {@link DualFrustumCamera#update}
   * @example
   * ```ts
   * rig.params.yaw += turnSpeed * dt;
   * ```
   */
  public readonly params: DualFrustumParams;
  /**
   * What the last {@link DualFrustumCamera#update} derived
   * @example
   * ```ts
   * splitGizmo.position.copyFrom(rig.state.splitCenter);
   * ```
   */
  public readonly state = new DualFrustumState();
  /**
   * The plane through the target, facing along the view, updated in place; give it to the view's
   * fog as `depthPlane` so both cameras fog a point alike
   * @example
   * ```ts
   * view.fog = { type: 'exponential', density: 0.002, depthPlane: rig.fogPlane };
   * ```
   */
  public readonly fogPlane = new Plane();
  /**
   * The light whose cascades follow the rig, if any
   * @example
   * ```ts
   * rig.shadowLight = sun;
   * ```
   */
  public shadowLight: DirectionalLight | undefined;
  /**
   * Whether {@link DualFrustumCamera#params}' `aspect` follows the view's size
   * @example
   * ```ts
   * rig.autoAspect = false;
   * ```
   */
  public autoAspect: boolean;

  private _boundLight?: DirectionalLight;
  private _previousShadowCamera?: Camera3D;
  private _previousNearCamera?: Camera3D;
  private readonly _previousCamera: Camera3D;
  private readonly _view: View3D;
  private _appliedMode: DualFrustumMode | null = null;

  constructor(options: DualFrustumCameraOptions) {
    const { view, aspect, shadowLight, ...rest } = options;
    const defaults = DualFrustumCamera.defaultParams;

    this._view = view;
    this._previousCamera = view.camera;
    this.autoAspect = aspect === undefined;
    this.shadowLight = shadowLight;
    this.params = {
      ...defaults,
      ...definedOnly(rest),
      aspect: aspect ?? defaults.aspect,
      target: { x: 0, y: 0, z: 0 },
    };

    this.orthographic = new Camera3D({ mode: 'orthographic', label: 'dualFrustumOrthographic' });
    this.perspective = new Camera3D({ mode: 'perspective', label: 'dualFrustumPerspective' });
    this.pass = new DualFrustumPass({ camera: this.orthographic });

    view.root.addChild(this.orthographic, this.perspective);
    view.passes = [...view.passes, this.pass];
    this.update();
  }

  /**
   * The point the cameras track, read on each update
   * @example
   * ```ts
   * rig.target = player.position;
   * ```
   */
  public get target(): PointData3D {
    return this.params.target;
  }

  /**
   * Sets the point the cameras track
   * @param value - The point, read on each update.
   */
  public set target(value: PointData3D) {
    this.params.target = value;
  }

  /**
   * Which cameras draw; see {@link DualFrustumMode}
   * @example
   * ```ts
   * rig.mode = 'orthographic';
   * ```
   */
  public get mode(): DualFrustumMode {
    return this.params.mode;
  }

  /**
   * Sets which cameras draw
   * @param value - The mode.
   */
  public set mode(value: DualFrustumMode) {
    this.params.mode = value;
  }

  /**
   * Places both cameras for the current parameters and applies the mode; allocates nothing, and
   * rebuilds the view's render graph only when the mode changed
   * @example
   * ```ts
   * app.ticker.add(() => rig.update());
   * ```
   */
  public update(): void {
    const params = this.params;
    const view = this._view;

    if (this.autoAspect && view.width > 0 && view.height > 0) params.aspect = view.width / view.height;

    const s = computeDualFrustum(params, this.state);
    const { right: R, up: U, forward: F } = s;

    _basis.set(R.x, U.x, -F.x, 0, R.y, U.y, -F.y, 0, R.z, U.z, -F.z, 0, 0, 0, 0, 1);

    const ortho = this.orthographic;
    ortho.quaternion.setFromRotationMatrix(_basis);
    ortho.position.copyFrom(s.orthoPosition);
    ortho.orthographicSize = s.orthoWidth * 0.5;
    ortho.near = s.orthoNear;
    ortho.far = s.orthoFar;

    const persp = this.perspective;
    persp.quaternion.setFromRotationMatrix(_basis);
    persp.position.copyFrom(s.perspectivePosition);
    persp.fov = (params.fov * 180) / Math.PI;
    persp.near = s.perspectiveClipNear;
    persp.far = s.perspectiveFar;

    this.fogPlane.normal.copyFrom(F);
    this.fogPlane.constant = -F.dot(s.target);

    const mode = params.mode;

    if (mode !== this._appliedMode) {
      this._appliedMode = mode;
      view.camera = mode === 'orthographic' ? ortho : persp;
      this.pass.enabled = mode === 'hybrid';
    }

    const light = this.shadowLight;

    if (this._boundLight !== light) {
      this._releaseLight();
      this._boundLight = light;
      this._previousShadowCamera = light?.shadow.camera;
      this._previousNearCamera = light?.shadow.nearCamera;
    }

    if (light) {
      light.shadow.camera = mode === 'orthographic' ? ortho : persp;
      light.shadow.nearCamera = mode === 'hybrid' ? ortho : undefined;
    }
  }

  /**
   * Removes the rig's cameras and pass from the view; restores the previous camera if the rig is active
   * @example
   * ```ts
   * rig.destroy();
   * ```
   */
  public destroy(): void {
    const view = this._view;

    if (view.camera === this.orthographic || view.camera === this.perspective) view.camera = this._previousCamera;
    view.passes = view.passes.filter((p) => p !== this.pass);
    this._releaseLight();
    this.orthographic.removeFromParent();
    this.perspective.removeFromParent();
  }

  private _releaseLight(): void {
    const shadow = this._boundLight?.shadow;
    if (!shadow) return;

    if (shadow.camera === this.orthographic || shadow.camera === this.perspective) {
      shadow.camera = this._previousShadowCamera;
    }
    if (shadow.nearCamera === this.orthographic || shadow.nearCamera === undefined) {
      shadow.nearCamera = this._previousNearCamera;
    }
    this._boundLight = undefined;
    this._previousShadowCamera = undefined;
    this._previousNearCamera = undefined;
  }
}

function definedOnly<T extends object>(o: T): Partial<T> {
  const out: Partial<T> = {};

  for (const key in o) if (o[key] !== undefined) out[key] = o[key];

  return out;
}
