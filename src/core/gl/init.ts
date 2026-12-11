import { extensions } from 'pixi.js';

import { LightingSystemGl } from './LightingSystemGl';
import { MeshSystemGl } from './MeshSystemGl';
import { MaterialSystemGl } from './shader/MaterialSystemGl';
import { View3DPipeGl } from './View3DPipeGl';

extensions.add(LightingSystemGl, MeshSystemGl, MaterialSystemGl, View3DPipeGl);

export * from './index';
