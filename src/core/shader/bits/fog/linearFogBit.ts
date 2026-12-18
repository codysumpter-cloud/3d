import type { ShaderBit } from '../../ShaderBit';

/** @internal */
export const linearFogBit: ShaderBit = {
  name: 'linearFog',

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
  let fogFactor = smoothstep(global.uFogParams.x, global.uFogParams.y, max(input.vFogDepth, 0.0));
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
  float fogFactor = smoothstep(uFogParams.x, uFogParams.y, max(vFogDepth, 0.0));
  finalColor = mix(finalColor, uFogColor, fogFactor);
`,
    },
  },
};
