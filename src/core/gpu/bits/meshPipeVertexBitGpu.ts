import type { ShaderBit } from '../../shader/ShaderBit';

/**
 * The mesh pipe's fetch; the skinning, morph and store access code read its `inst`, `renderable` and `vMaterialIndex`
 * @internal
 */
export const meshPipeVertexBitGpu: ShaderBit = {
  name: 'meshPipeVertex',
  gpu: {
    vertex: {
      fetch: /*wgsl*/ `let inst = uRenderableInstanceStorage[instanceIndex];
  let renderable = uRenderableStorage[inst.id];
  let vMaterialIndex = renderable.materialIndex;
  output.vMaterialIndex = vMaterialIndex;
  modelMatrix = uRenderableStorage[0].transform * renderable.transform;`,
    },
  },
};
