import { extensions } from 'pixi.js';

import { ComputeSystemGpu } from './ComputeSystemGpu';
import { LightingSystemGpu } from './LightingSystemGpu';
import { MeshSystemGpu } from './MeshSystemGpu';
import { MipChainSystemGpu } from './MipChainSystemGpu';
import { MaterialSystemGpu } from './shader/MaterialSystemGpu';
import { View3DPipeGpu } from './View3DPipeGpu';

extensions.add(ComputeSystemGpu, LightingSystemGpu, MeshSystemGpu, MipChainSystemGpu, MaterialSystemGpu, View3DPipeGpu);

export * from './index';
