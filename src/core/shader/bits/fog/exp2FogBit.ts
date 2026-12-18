import type { ShaderBit } from '../../ShaderBit';

/** @internal */
export const exp2FogBit: ShaderBit = {
  name: 'exp2Fog',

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
  let fogD = global.uFogParams.z * max(input.vFogDepth, 0.0);
  let fogFactor = 1.0 - exp(-fogD * fogD);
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
  float fogD = uFogParams.z * max(vFogDepth, 0.0);
  float fogFactor = 1.0 - exp(-fogD * fogD);
  finalColor = mix(finalColor, uFogColor, fogFactor);
`,
    },
  },
};
