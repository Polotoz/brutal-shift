import * as THREE from 'three'

/**
 * Tone mapping and color grading in one function. three.js calls it at the end of every material when drawing straight
 * to the screen, and the last pass calls it otherwise, so that both give the same picture.
 */
const GRADED = /* glsl */ `
  vec3 CustomToneMapping(vec3 color) {
    color = ACESFilmicToneMapping(color);
    float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
    // Cold shadows, warm highlights, slightly less color in between.
    color = mix(vec3(light), color, 0.92);
    color *= mix(vec3(0.93, 1.0, 1.07), vec3(1.05, 1.0, 0.94), smoothstep(0.05, 0.6, light));
    // Gentle contrast around a dark grey. Black is left alone: players hide there.
    return saturate(mix(color, color * color * (3.0 - 2.0 * color), 0.22));
  }
`
const chunk = THREE.ShaderChunk.tonemapping_pars_fragment
const placeholder = 'vec3 CustomToneMapping( vec3 color ) { return color; }'
if (!chunk.includes(placeholder)) throw new Error('three.js no longer has a custom tone mapping function')
THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(placeholder, () => GRADED)

export const setGrading = (gl: THREE.WebGLRenderer, enabled: boolean): void => {
  gl.toneMapping = enabled ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping
}
