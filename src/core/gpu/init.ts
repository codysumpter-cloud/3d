import { extensions } from 'pixi.js';

import { EnvironmentSystem } from '../EnvironmentSystem';
import { ComputeSystemGpu } from './ComputeSystemGpu';
import { MeshSystemGpu } from './MeshSystemGpu';
import { MipChainSystemGpu } from './MipChainSystemGpu';
import { MaterialSystemGpu } from './shader/MaterialSystemGpu';
import { View3DPipeGpu } from './View3DPipeGpu';

extensions.add(ComputeSystemGpu, EnvironmentSystem, MeshSystemGpu, MipChainSystemGpu, MaterialSystemGpu, View3DPipeGpu);

export * from './index';
