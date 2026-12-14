# Sphere impostors in your pipe

A draw pipe whose pixels a material shades as something other than the triangles it drew. `BallPipe` draws a pyramid
of 139 clay balls, each as one flat disc that faces the camera, with the clay material's own shader. Its fragment
`fetch` runs first at every pixel and writes the normal and the world position that the material reads, so they are
those of a sphere, and the material lights and shadows the disc as a ball. The ball on top is a real `Mesh3D` with the
same material, and you can't tell it from the rest. The idea to leave with: a pipe can work out what a material shades
at each pixel, and the material then treats that pixel as it treats a mesh's.

![A square pyramid of pink clay balls, seven a side at its base and one on top, standing on a light and lavender checker floor that fades into a pale haze; every ball is round and shaded, the balls on the right face lie partly in each other's shadow, and the pyramid casts a soft shadow on the floor to its right; the pane in the top right shows fragmentFetch ticked](reference.png)

## API

- `ShaderBit` and its fragment `fetch` slot: `gpu.fragment.fetch` is code that runs before any of the material's, and
  it may write `input`, the varyings that code reads. `ballFetchBit` writes `input.vPosition` and `input.vNormal`. They
  arrive as the vertex stage left them, the disc's, so the fetch moves the position out to the sphere and tilts the
  normal. The lighting reads the normal, and the shadow lookup and the view direction read the position. Only WebGPU
  has the slot. It writes no depth: a pixel keeps the disc's depth, so balls may touch but not overlap.
- `ShaderBit`'s vertex `fetch`, `interStage`, `attributes` and `bindings`: `ballBit` builds the disc in WGSL and GLSL.
  Its vertex `fetch` sets the engine's `position` and `normal` locals from the disc's own attributes, `interStage`
  passes `vBallAcross` on to the fragment stage, and `bindings.pipe` declares the radius.
- `session.renderer.material3d.compilePassShader`: compiles the material's shader for one pass around the pipe's bits.
  The opaque pass gets the whole material; a shadow map gets only what a depth needs. The pipe keeps one shader per
  pass and compiles on that pass's first draw.
- `session.renderer.material3d.bindMaterial`: binds the material to the shader before each draw, since materials of
  one kind share a shader.
- `BaseMaterial3D` and `MaterialUser`: any material can shade the balls. The pipe joins `material.users` in `init` and
  leaves in `unload`, so `onMaterialShaderChanged` tells it to drop its shaders when the material's shader changes.
  `onMaterialPassesChanged` is empty, since `hasDraws` picks the pipe's passes.
- `renderer.material3d.materialStoreBuffer.register`: gives the material its row in the renderer's material store in
  `init`, before the first frame uploads the store.
- `DrawPipe`: the interface `BallPipe` implements. `onShaderSettingsChanged` drops the shaders when the view's fog,
  lights or shadows change. `renderableCount` and `renderableBounds` tell a directional light's shadow fit that the
  pipe casts shadows and where.
- `DrawModeBit` and `RenderPassBit`: `modes` is `SHADED | DEPTH`, and `hasDraws` answers yes for
  `RenderPassBit.OPAQUE` and `RenderPassBit.SHADOW`, so the balls draw with the solid meshes and into every shadow
  map. The disc faces the camera of whichever pass draws it, so in a shadow map it faces the light.
- `PipeDrawOptions` and `RenderSession`: what `draw` receives. `draw.cameraData.bindGroup` is the pass's camera, the
  shader's second group, `session.globalBindGroup` is the view's values, the first, and
  `session.view3d.passByBit[draw.passBit]` is the pass, whose `descriptor.state` is the state a shadow map draws with.
- `Box`: the pipe's `bounds`, grown round every ball with `expandByPoint` and added to the shadow fit with `union`.
- `Geometry`, from `pixi.js`: a fan of 32 triangles for the disc, drawn once per ball, with the centres as an
  `instance` attribute.
- `BindGroup` and `UniformGroup`, from `pixi.js`: the group named `pipe`, a material shader's third, with the radius.
- `Shader`, `WebGLRenderer` and `WebGPURenderer`, from `pixi.js`: the compiled shader's type, and what `init` receives.
- `RendererType`, from `pixi.js`: `index.ts` checks `app.renderer.type`. On WebGL the pipe starts without the fetch,
  so the balls draw as flat discs, and the pane's box is greyed.
- `View3D` and its `pipes` option: `new View3D({ pipes: [balls] })` gives the view its pipe for its whole life.
- `Mesh3D`: the top ball, on the kit's clay sphere geometry and the same material as the pipe.
- `OrbitCamera` from `@pixi/3d/extras`: drag to orbit, with damping and distance and angle limits.
- `Application`, from `pixi.js`.

## Controls

- Drag to orbit; the discs turn to face the camera, and the shading stays that of spheres.
- Pane: `fragmentFetch` takes the fetch out of the pipe's shaders. Every ball but the top one turns into the flat
  disc it is, lit as one flat face and cut in two by its own shadow. It is greyed on WebGL, which has no fragment
  fetch and draws the discs.

## Files

- `index.ts`: the lesson. The pyramid's centres, the pipe, the view that takes it, the mesh on top and the pane.
- `BallPipe.ts`: the pipe. Its disc geometry, the `DrawPipe` and `MaterialUser` members, and its two bits: the disc
  in both languages and the fragment fetch in WGSL.

From the theme kit (`examples/shared/theme/README.md`): `ThemeStage` with `shadowOverFloor`, `clayGeometry`,
`clayMaterial`, `ThemePane`, `LoadingScreen`, `fitPortrait` and the palette.

## See also

- [Your own draw pipe](../shaders_custom-pipe/README.md): a pipe with a whole shader of its own, and no material.
- [Grass](../instancing_grass/README.md): `GrassPipe` draws with a material too, through a vertex `fetch` alone.
- [Adding to a built-in material](../shaders_extra-bits/README.md): bits on a mesh's material, in its other slots.

## Reference image

`reference.png` is the page at 1280 × 720 on WebGPU and the light theme, 30 frames (0.48 s) after it comes up.
`npm run test:example-shots -- shaders_impostor-pipe` checks the example against it on WebGPU; add `--update` to
retake it after an intended change. WebGL draws flat discs on purpose, so the check there is only that the page logs
no error or warning.
