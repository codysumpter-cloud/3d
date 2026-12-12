import { Buffer, BufferUsage } from 'pixi.js';
import type { WebGLRenderer } from 'pixi.js';
import { describe, expect, it } from 'vitest';

import { CameraData } from '~/core/CameraData';
import { DrawModeBit } from '~/core/DrawPipe';
import type { DrawPipe } from '~/core/DrawPipe';
import { ShadowRenderPassGl } from '~/core/gl/ShadowRenderPassGl';
import type { DepthHandle } from '~/core/render-graph/ResourceHandle';
import { DirectionalLight } from '~/scene/lights/DirectionalLight';
import type { ShadowData } from '~/scene/lights/Light';
import { View3D } from '~/scene/View3D';

function shadowPass(pipes: DrawPipe[] = []): ShadowRenderPassGl {
  const pass = new ShadowRenderPassGl({
    renderer: { renderPipes: { view3d: null } } as unknown as WebGLRenderer,
    shadowMapHandle: null as unknown as DepthHandle,
  });
  pass.beginFrame(new View3D({ pipes }));

  return pass;
}

describe('ShadowRenderPassBase.releaseShadow', () => {
  it("frees each cascade's realized UBO buffer along with its bind group, which nothing else frees on WebGPU", () => {
    const cameraData = new CameraData();
    cameraData.uniformGroup.buffer = new Buffer({ data: new Float32Array(16), usage: BufferUsage.UNIFORM });
    const light = new DirectionalLight();
    light._gpuShadowData = { cascades: [{ cameraData }] } as unknown as ShadowData;

    shadowPass().releaseShadow(light);

    expect(cameraData.uniformGroup.buffer.destroyed).toBe(true);
    expect(light._gpuShadowData).toBeNull();
  });

  it("calls each of the view's pipes' releasePass with every cascade's uid", () => {
    const released: number[] = [];
    const pipe: DrawPipe = {
      modes: DrawModeBit.DEPTH,
      hasDraws: () => true,
      draw() {},
      releasePass: (uid: number) => released.push(uid),
    };
    const light = new DirectionalLight();
    light._gpuShadowData = {
      cascades: [{ uid: 7, cameraData: new CameraData() }, undefined, { uid: 9, cameraData: new CameraData() }],
    } as unknown as ShadowData;

    shadowPass([pipe, { modes: DrawModeBit.DEPTH, hasDraws: () => true, draw() {} }]).releaseShadow(light);

    expect(released).toEqual([7, 9]);
  });
});
