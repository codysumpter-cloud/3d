import { extensions } from 'pixi.js';

import { LightingSystem } from '../LightingSystem';
import { MeshSystemGl } from './MeshSystemGl';
import { MaterialSystemGl } from './shader/MaterialSystemGl';
import { View3DPipeGl } from './View3DPipeGl';

extensions.add(LightingSystem, MeshSystemGl, MaterialSystemGl, View3DPipeGl);

export * from './index';
