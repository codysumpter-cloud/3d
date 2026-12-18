import type { ShaderBit } from '../../ShaderBit';

/** @internal */
export const exponentialFogBit: ShaderBit = {
  name: 'exponentialFog',

  interStage: {
    vFogDepth: 'f32',
  },

  gpu: {
    vertex: {
      afterTransform: /*wgsl*/ `
  output.vFogDepth = select(
    -(camera.uViewMatrix * worldPosition).z,
    dot(global.uFogPlane.xyz, worldPosition.xyz) + global.uFogPlane.w,
    dot(global.uFogPlane.xyz, global.uFogPlane.xyz) > 0.0,
  );
`,
    },
    fragment: {
      end: /*wgsl*/ `
  let fogFactor = 1.0 - exp(-global.uFogParams.z * max(input.vFogDepth, 0.0));
  finalColor = mix(finalColor, global.uFogColor, fogFactor);
`,
    },
  },

  gl: {
    vertex: {
      afterTransform: /*glsl*/ `
  vFogDepth = dot(uFogPlane.xyz, uFogPlane.xyz) > 0.0
    ? dot(uFogPlane.xyz, worldPosition.xyz) + uFogPlane.w
    : -(uViewMatrix * worldPosition).z;
`,
    },
    fragment: {
      end: /*glsl*/ `
  float fogFactor = 1.0 - exp(-uFogParams.z * max(vFogDepth, 0.0));
  finalColor = mix(finalColor, uFogColor, fogFactor);
`,
    },
  },
};
