/** Compare the spacing of identical gateposts before and beyond the camera split. */
import { View3D } from '@pixi/3d';
import { DualFrustumCamera } from '@pixi/3d/extras';
import { Application } from 'pixi.js';

import { rendererPreference } from '../../playground/src/getPreference';
import { LoadingScreen } from '../shared/theme/LoadingScreen';
import { THEMES, themeFromUrl } from '../shared/theme/palette';
import { ThemePane } from '../shared/theme/ThemePane';
import { ThemeStage } from '../shared/theme/ThemeStage';
import { createAvenue } from './scene';

const TITLE = 'Dual frustum';
const theme = themeFromUrl();
// Up before the renderer, so the page is never blank.
const loading = new LoadingScreen({ theme, label: TITLE });
const app = new Application();

await app.init({
  preference: rendererPreference,
  resizeTo: window,
  background: THEMES[theme].haze,
  antialias: true,
  autoStart: false,
  resolution: Math.min(window.devicePixelRatio, 2),
  autoDensity: true,
});
loading.progress(0.2);

const view3d = new View3D({ autoResize: true, width: app.screen.width, height: app.screen.height });
const stage = new ThemeStage(view3d, { theme });

app.stage.addChild(view3d);
createAvenue(view3d.root);

// The front rows keep their width. Beyond the split the same gap narrows with distance.
const rig = new DualFrustumCamera({
  view: view3d,
  shadowLight: stage.key,
  pitch: -0.32,
  orthoHeight: 9,
  splitOffset: 1,
});

rig.target = { x: 0, y: 1, z: 0 };
// Measure haze from the target so a post gets the same colour in either pass.
stage.fog.depthPlane = rig.fogPlane;
stage.fog.near = 6;
stage.fog.far = 34;

const pane = new ThemePane({ title: TITLE, stage });
const folder = pane.addFolder({ title: 'camera' });

folder.addBinding(rig, 'mode', {
  options: { hybrid: 'hybrid', orthographic: 'orthographic', perspective: 'perspective' },
});
folder.addBinding(rig.params, 'splitOffset', { min: -4, max: 10, step: 0.1 });
folder.addBinding(rig.params, 'yaw', { min: -0.65, max: 0.65 });
folder.addBinding(stage.key.shadow, 'strength', { min: 0, max: 1 });

function tick(dt: number): void {
  stage.update(dt);
  rig.params.orthoHeight = Math.max(9, (9 * app.screen.height) / app.screen.width);
  rig.update();
}

app.ticker.add((ticker) => tick(Math.min(ticker.deltaMS / 1000, 1 / 15)));
tick(0);
app.render();
document.body.appendChild(app.canvas);
await loading.finish();
app.start();
