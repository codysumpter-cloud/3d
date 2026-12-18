---
title: Dual-frustum camera
description: Keep nearby objects the same size as they move in depth while distant scenery shrinks toward the horizon.
category: extras:camera
---

# Dual-frustum camera

Imagine a path that runs from a village into the mountains. You want the paving stones around the player to stay the same size, but you want the path to narrow in the distance.

{@link DualFrustumCamera} draws one scene with two [cameras](../../scene/__docs__/cameras.md). A camera's frustum is the region it can see. The orthographic camera sees a box around the player. The perspective camera sees a region that widens into the distance. Where the two regions meet, both cameras frame the same rectangle.

## Frame the player

Create the rig once for your {@link View3D}. The rig adds both cameras to the scene and a pass to draw the foreground.

```ts
import { DualFrustumCamera } from '@pixi/3d/extras';

const rig = new DualFrustumCamera({
  view: view3d,
  orthoHeight: 18,
  splitOffset: 20,
});
```

Here the foreground fills the screen with 18 world units measured vertically in the picture. The path starts to narrow 20 units beyond the target, measured along the viewing direction. With a tilted camera, that distance differs from the distance along the ground.

## Follow the player

Set {@link DualFrustumCamera#target | rig.target} to the player's position in world coordinates. Call {@link DualFrustumCamera#update | rig.update()} after the player moves and after the view changes size. With no explicit aspect ratio, the rig reads the view's width and height on each update.

```ts
rig.target = { x: 4, y: 1, z: -8 };
rig.update();
```

To turn both cameras together, change {@link DualFrustumCamera#params | rig.params}. The rig takes angles in radians.

```ts
rig.params.yaw = Math.PI / 4;
rig.params.pitch = -Math.PI / 6;
rig.update();
```

## Place the transition

A straight road edge can change direction on screen where the projections meet. Increase `splitOffset` to push that bend past the playable area. Decrease `orthoHeight` to zoom in on the foreground.

To compare the path with and without perspective, change {@link DualFrustumCamera#mode | rig.mode} to `'orthographic'` or `'perspective'` and call `rig.update()`. Switch back to `'hybrid'` to use both cameras.

## Match fog and shadows

The cameras sit at different distances from the player. Give {@link View3D#fog | view3d.fog} the rig's {@link DualFrustumCamera#fogPlane | fogPlane} so both cameras measure fog depth from the same plane through the target.

```ts
view3d.fog = { type: 'exponential', density: 0.025, depthPlane: rig.fogPlane };
```

For a {@link DirectionalLight} with cascaded shadows, set {@link DualFrustumCamera#shadowLight | rig.shadowLight} to that light and call `rig.update()`. The rig supplies both cameras for the shadow calculation in hybrid mode and the active camera in either single-camera mode.

## Switch back

Stop updating the rig and remove the fog you added above. {@link DualFrustumCamera#destroy | rig.destroy()} removes the foreground pass and detaches both cameras. If either camera is active, the view returns to its previous camera.

```ts
view3d.fog = null;
rig.destroy();
```
