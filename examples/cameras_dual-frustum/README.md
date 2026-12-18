# Dual frustum

Follow the pink and purple posts up the avenue. Each pair stands six units apart. In hybrid mode, the nearest pairs stay equally wide on screen. The path narrows only after it crosses the split. The two cameras meet there and share a fog plane so the haze stays continuous.

## Controls

- Switch **mode** to orthographic to keep both rows parallel or perspective to make them converge from the start.
- Increase **splitOffset** in hybrid mode to keep more rows at full width.
- Turn **yaw** to see the path from the side. Set **strength** to zero to remove the shadows.
- Switch the theme to compare the lighting.

## Files

- `index.ts` sets up the camera, fog, shadows, ThemeStage, LoadingScreen and ThemePane.
- `scene.ts` builds the repeated posts and paving with shared clay materials and geometry.

## See also

[Projection](../cameras_projection/) compares individual cameras. [Shadows](../shadows_basics/) shows how lights cast shadows.

## Reference image

The light theme at 1280 × 720 after 30 frames on WebGPU. Run `npm run test:example-shots -- cameras_dual-frustum` to compare both renderers.
