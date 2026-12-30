import * as THREE from 'three'

/**
 * Shadows of moving things. The light of the arena is baked, so its only real-time lamp is weak and its shadow alone
 * would not show: here it also takes away a part of the baked light.
 * shortcut: the shadow goes through floors, down to the reach of the lamp; use a contact shadow if it ever misleads.
 * Its point lamps are also skipped beyond their reach, instead of being computed for nothing.
 */
export const KEY_SHADOW_CHUNK = replaceOnce(
  replaceOnce(
    THREE.ShaderChunk.lights_fragment_begin,
    // The first one of the file: point lamps.
    'RE_Direct( directLight, geometryPosition',
    'if ( directLight.visible ) RE_Direct( directLight, geometryPosition',
  ),
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap',
  'directLight.color *= keyShadow = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap',
)
export const SHADOWED_BAKED_LIGHT = 'mix(0.42, 1.0, keyShadow)'

const RANGE = 14
const HEIGHT = 16

export function castsShadowOnBakedLight(material: THREE.MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'baked'
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = replaceEach(shader.fragmentShader, {
      '#include <common>': '#include <common>\nfloat keyShadow = 1.0;',
      '#include <lights_fragment_begin>': KEY_SHADOW_CHUNK,
      '#include <lights_fragment_maps>': replaceOnce(
        THREE.ShaderChunk.lights_fragment_maps,
        'irradiance += lightMapIrradiance;',
        `irradiance += lightMapIrradiance * ${SHADOWED_BAKED_LIGHT};`,
      ),
    })
  }
}

export function replaceOnce(source: string, from: string, to: string): string {
  if (!source.includes(from)) throw new Error(`three.js no longer has this in its shaders: ${from}`)
  return source.replace(from, () => to)
}

export const replaceEach = (source: string, changes: Record<string, string>): string =>
  Object.entries(changes).reduce((result, [from, to]) => replaceOnce(result, from, to), source)

/** The lamp above the player: only what is close enough to matter casts a shadow. */
export class KeyLight {
  readonly light = new THREE.DirectionalLight('#dfe8ee', 0.3)
  private readonly direction = new THREE.Vector3(0.22, 1, 0.16)

  constructor(scene: THREE.Scene) {
    const { camera } = this.light.shadow
    camera.left = camera.bottom = -RANGE
    camera.right = camera.top = RANGE
    camera.near = 1
    camera.far = HEIGHT * 2
    this.light.shadow.radius = 2.5
    this.light.shadow.normalBias = 0.03
    this.light.position.copy(this.direction).multiplyScalar(HEIGHT)
    scene.add(this.light, this.light.target)
  }

  /** Pixels along each side, or 0 for no shadows. */
  setResolution(size: number): void {
    const { light } = this
    light.castShadow = size > 0
    if (size === 0 || light.shadow.mapSize.x === size) return
    light.shadow.mapSize.setScalar(size)
    light.shadow.map?.dispose()
    light.shadow.map = null
  }

  follow(eye: THREE.Vector3): void {
    if (!this.light.castShadow) return
    // Whole steps: the edges of the shadows would crawl otherwise.
    const step = (RANGE * 2) / this.light.shadow.mapSize.x
    const { target } = this.light
    target.position.set(Math.round(eye.x / step) * step, eye.y, Math.round(eye.z / step) * step)
    this.light.position.copy(this.direction).multiplyScalar(HEIGHT).add(target.position)
  }
}
