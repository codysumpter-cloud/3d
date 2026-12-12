import type { InstanceDataLayout } from '../batcher/instanceDataLayout';
import type { MaterialShaderForm } from './bits/materialBindingsBit';
import type { MaterialShaderInputs } from './MaterialShaderInputs';
import type { ShaderBit } from './ShaderBit';
import type { ShaderCompilerPlugin } from './ShaderCompilerPlugin';

/**
 * How {@link MaterialSystemGpu#compilePassShader | compilePassShader} builds a material's shader, and whether it binds
 * the material
 * @category rendering
 * @advanced
 */
export interface CompilePassShaderOptions {
  /** The attributes the pipe's geometry carries and how it draws; none when left out */
  inputs?: MaterialShaderInputs;
  /** How the shader reads the material's data; `'direct'` when left out */
  form?: MaterialShaderForm;
  /**
   * Whether the call registers the material with the
   * {@link MaterialSystemGpu#materialStoreBuffer | materialStoreBuffer}, uploads it and sets the shader's material
   * bind group; `true` when left out. Pass `false` to do that yourself
   */
  bind?: boolean;
  /** The mesh pipe's; without them a bit that reads instance data throws @internal */
  plugins?: readonly ShaderCompilerPlugin[];
  /** @internal */
  instanceLayout?: InstanceDataLayout;
  /**
   * WebGL: the mesh pipe's bit that sets the material's row, which only the engine's template declares, so it isn't
   * one of the pipe's bits
   * @internal
   */
  materialRowBitGl?: ShaderBit;
}
