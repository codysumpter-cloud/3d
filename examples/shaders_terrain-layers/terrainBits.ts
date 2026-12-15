/** The terrain's two shader bits: the height bit raises the plane, and the layers bit paints it from the array */

import type { ShaderBit } from '@pixi/3d';

/** The terrain's side in world units, which the plane's width and height match */
export const TERRAIN_SIZE = 8;

/** UV distance to the height samples the slope is taken from: 2 texels of the 256 wide heightmap, so 8-bit steps don't band the light */
const NORMAL_STEP = 2 / 256;
/** World distance between the two samples on each axis */
const NORMAL_RUN = 2 * NORMAL_STEP * TERRAIN_SIZE;
/** How many times each ground layer repeats across the terrain */
const LAYER_REPEAT = 6;
/** The heights, 0 to 1 of the heightmap, over which grass gives way through dirt to rock */
const GRASS_TOP = [0.3, 0.55];
/** Half the width of the snow line and the rock slope's edges, so a layer fades into the next */
const EDGE = 0.04;

/** The `material` fields the bits declare, which `material.data` holds once the bits are in `extraBits` */
export interface TerrainData {
  /** The height of white in the heightmap, in world units */
  terrainHeight: number;
  /** The height, 0 to 1 of the heightmap, above which the ground is snow */
  snowLine: number;
  /** How steep ground turns to rock: 1 minus the up component of its normal, so 0 is flat and 1 is a cliff */
  rockSlope: number;
}

// `toFixed` writes each number as a float literal, which both WGSL and GLSL read.
const STEP = NORMAL_STEP.toFixed(6);
const RUN = NORMAL_RUN.toFixed(6);
const REPEAT = LAYER_REPEAT.toFixed(1);
const GRASS_LOW = GRASS_TOP[0].toFixed(2);
const GRASS_HIGH = GRASS_TOP[1].toFixed(2);
const BLEND = EDGE.toFixed(2);

/**
 * Raises each vertex of the flat plane by the heightmap, and turns its normal to the slope there
 *
 * A vertex reads the heightmap with `sampleHeightDirect`, since only the fragment stage can pick a mip. The plane lies
 * in its own XY plane, so the height goes on `position.z`, and the normal comes from the height's change along u and
 * v. Its `level: 'shape'` keeps it in the shadow pass, so the mountains cast the shadow of their raised shape. It
 * hands the height to the layers bit through `vTerrainHeight`.
 */
export const heightBit = {
  name: 'terrainHeight',
  level: 'shape',
  textures: ['height'],
  interStage: { vTerrainHeight: 'f32' },
  bindings: { material: { terrainHeight: 'f32' } },
  gpu: {
    vertex: {
      beforeTransform: /* wgsl */ `
let terrainHere = sampleHeightDirect(uv).r;
let terrainAlongU = sampleHeightDirect(uv + vec2<f32>(${STEP}, 0.0)).r - sampleHeightDirect(uv - vec2<f32>(${STEP}, 0.0)).r;
let terrainAlongV = sampleHeightDirect(uv + vec2<f32>(0.0, ${STEP})).r - sampleHeightDirect(uv - vec2<f32>(0.0, ${STEP})).r;
let terrainRise = material.terrainHeight / ${RUN};
position.z += terrainHere * material.terrainHeight;
normal = normalize(vec3<f32>(-terrainAlongU * terrainRise, -terrainAlongV * terrainRise, 1.0));
output.vTerrainHeight = terrainHere;
`,
    },
  },
  gl: {
    vertex: {
      beforeTransform: /* glsl */ `
float terrainHere = sampleHeightDirect(uv).r;
float terrainAlongU = sampleHeightDirect(uv + vec2(${STEP}, 0.0)).r - sampleHeightDirect(uv - vec2(${STEP}, 0.0)).r;
float terrainAlongV = sampleHeightDirect(uv + vec2(0.0, ${STEP})).r - sampleHeightDirect(uv - vec2(0.0, ${STEP})).r;
float terrainRise = material.terrainHeight / ${RUN};
position.z += terrainHere * material.terrainHeight;
normal = normalize(vec3(-terrainAlongU * terrainRise, -terrainAlongV * terrainRise, 1.0));
vTerrainHeight = terrainHere;
`,
    },
  },
} satisfies ShaderBit;

/**
 * Paints each pixel from the `layers` array: grass, dirt, rock and snow, in that order
 *
 * Declaring the slot as a `texture_2d_array<f32>` gives `sampleLayers(uv, layer)` its layer argument. The bit turns
 * height and slope into a layer number between 0 and 3: grass climbs through dirt to rock, snow caps the peaks above
 * `snowLine`, and slopes steeper than `rockSlope` turn to rock. It reads the two layers either side of that number
 * and blends them, so every pixel costs two samples from one texture, however many layers the array holds.
 */
export const layersBit = {
  name: 'terrainLayers',
  textures: [{ name: 'layers', type: 'texture_2d_array<f32>' }],
  bindings: { material: { snowLine: 'f32', rockSlope: 'f32' } },
  gpu: {
    fragment: {
      material: /* wgsl */ `
let terrainSteep = smoothstep(material.rockSlope - ${BLEND}, material.rockSlope + ${BLEND}, 1.0 - normal.y);
let terrainByHeight = 2.0 * smoothstep(${GRASS_LOW}, ${GRASS_HIGH}, input.vTerrainHeight)
  + smoothstep(material.snowLine - ${BLEND}, material.snowLine + ${BLEND}, input.vTerrainHeight);
let terrainLayer = mix(terrainByHeight, 2.0, terrainSteep);
let terrainBelow = i32(floor(terrainLayer));
let terrainUV = layersUV * ${REPEAT};
let terrainColor = mix(
  sampleLayers(terrainUV, terrainBelow),
  sampleLayers(terrainUV, min(terrainBelow + 1, 3)),
  fract(terrainLayer)
);
albedo *= decodeColor(terrainColor.rgb);
`,
    },
  },
  gl: {
    fragment: {
      material: /* glsl */ `
float terrainSteep = smoothstep(material.rockSlope - ${BLEND}, material.rockSlope + ${BLEND}, 1.0 - normal.y);
float terrainByHeight = 2.0 * smoothstep(${GRASS_LOW}, ${GRASS_HIGH}, vTerrainHeight)
  + smoothstep(material.snowLine - ${BLEND}, material.snowLine + ${BLEND}, vTerrainHeight);
float terrainLayer = mix(terrainByHeight, 2.0, terrainSteep);
int terrainBelow = int(floor(terrainLayer));
vec2 terrainUV = layersUV * ${REPEAT};
vec4 terrainColor = mix(
  sampleLayers(terrainUV, terrainBelow),
  sampleLayers(terrainUV, min(terrainBelow + 1, 3)),
  fract(terrainLayer)
);
albedo *= decodeColor(terrainColor.rgb);
`,
    },
  },
} satisfies ShaderBit;
