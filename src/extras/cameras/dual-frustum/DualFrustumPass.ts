import type { RenderGraph } from '../../../core/render-graph/RenderGraph';
import { BlendedRefractionPass } from '../../../core/render-passes/blended-refraction/BlendedRefractionPass';
import { CopyDepthPass } from '../../../core/render-passes/copy-depth/CopyDepthPass';
import { CopyOpaquePass } from '../../../core/render-passes/copy-opaque/CopyOpaquePass';
import { DepthClearPass } from '../../../core/render-passes/depth-clear/DepthClearPass';
import { OpaqueRenderPass } from '../../../core/render-passes/opaque/OpaqueRenderPass';
import { TransmissionRenderPass } from '../../../core/render-passes/transmission/TransmissionRenderPass';
import { TransparentRenderPass } from '../../../core/render-passes/transparent/TransparentRenderPass';
import { Pass3D } from '../../../post-processing/Pass3D';
import type { Pass3DOptions, PassContext, SceneStage } from '../../../post-processing/Pass3D';
import type { Camera3D } from '../../../scene/cameras/Camera3D';

/**
 * Constructor options for {@link DualFrustumPass}
 * @category extras:camera
 * @advanced
 */
export interface DualFrustumPassOptions extends Pass3DOptions {
  /** The camera that draws the foreground; keep it in the view's scene */
  camera: Camera3D;
}

/**
 * Draws the foreground of a dual-frustum view: after the view's own camera has drawn the
 * background, clears depth and draws the scene's opaque, refractive and transparent meshes again from a
 * second camera, over the background's colour
 *
 * The foreground camera's far plane is the background camera's near plane, so each mesh is drawn
 * only where it lies, and a mesh crossing the plane is cut cleanly in two. A
 * {@link DualFrustumCamera} adds and toggles this pass for you.
 * @example
 * ```ts
 * view.camera = perspective;
 * view.passes = [new DualFrustumPass({ camera: orthographic })];
 * ```
 * @category extras:camera
 * @advanced
 */
export class DualFrustumPass extends Pass3D {
  /** Draws after the view's own scene, over its colour */
  public readonly stage: SceneStage = 'afterTransparent';

  /** The camera that draws the foreground; keep it in the view's scene */
  public readonly camera: Camera3D;

  constructor(options: DualFrustumPassOptions) {
    super(options);
    this.camera = options.camera;
  }

  /**
   * Adds the depth clear and the foreground draws
   * @param graph - Render graph being built.
   * @param ctx - Renderer and shared handles for this build.
   */
  public build(graph: RenderGraph, ctx: PassContext): void {
    const { renderer } = ctx;
    const camera = this.camera;

    graph.addPass(new DepthClearPass({ renderer, camera }));
    graph.addPass(new OpaqueRenderPass({ renderer, camera }));
    const opaqueDepthHandle = graph.createDepth({ label: 'foregroundOpaqueDepth' });
    const opaqueColorHandle = graph.createColor({ autoGenerateMipmaps: true, label: 'foregroundOpaqueColor' });

    graph.addPass(new CopyDepthPass({ renderer, camera, opaqueDepthHandle }));
    graph.addPass(new CopyOpaquePass({ renderer, camera, opaqueColorHandle }));
    graph.addPass(new TransmissionRenderPass({ renderer, camera, opaqueColorHandle }));
    graph.addPass(new BlendedRefractionPass({ renderer, camera, opaqueColorHandle, opaqueDepthHandle }));
    graph.addPass(new TransparentRenderPass({ renderer, camera }));
  }
}
