import { extensions } from 'pixi.js';

import { MeshSystemGl } from './MeshSystemGl';
import { MaterialSystemGl } from './shader/MaterialSystemGl';
import { View3DPipeGl } from './View3DPipeGl';

extensions.add(MeshSystemGl, MaterialSystemGl, View3DPipeGl);

export * from './index';
