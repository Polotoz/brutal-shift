import { LIGHTMAP_RANGE } from '@brutal-shift/shared'
import * as THREE from 'three'
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { createGlowMaterial } from './materials.ts'
import { KEY_SHADOW_CHUNK, replaceEach, replaceOnce, SHADOWED_BAKED_LIGHT } from './shadowedLight.ts'
import { limitSize } from './textureLoader.ts'

interface Look {
  /** Files to read, when they are not named after the material. */
  color?: string
  relief?: string
  tint?: string
  /** Multiplies the color, tint included. */
  brightness?: number
  /** Depth of the normal map. */
  depth?: number
  /** Multiplies the roughness of the texture. */
  roughness?: number
  /** Multiplies the metalness of the texture. Pure metal is black where nothing bright faces it. */
  metalness?: number
}

/** Materials of art/materials/materials.json, plus variants that only differ by their paint. */
const LOOKS: Record<string, Look> = {
  concreteWall: { depth: 1.2 },
  concreteFrame: { depth: 1.2 },
  concreteRebar: { depth: 1.4 },
  concreteCracked: { depth: 1.4 },
  concreteFloor: { depth: 1.1 },
  oxidizedSteel: {},
  brushedSteel: { metalness: 0.8 },
  darkMetal: { tint: '#ffffff', brightness: 2.2, metalness: 0.45 },
  tiles: { roughness: 0.8 },
  rust: { tint: '#d8cfc6' },
  grating: { tint: '#dcd6c8', metalness: 0.7 },
  rubber: { depth: 0.6 },
  hazard: { relief: 'paint' },
  paintOchre: { color: 'paint', relief: 'paint', tint: '#b8842a' },
  paintRed: { color: 'paint', relief: 'paint', tint: '#9c2f1f' },
  paintGrey: { color: 'paint', relief: 'paint', tint: '#7e8a87' },
  paintBlue: { color: 'paint', relief: 'paint', tint: '#3c6980' },
  copper: { color: 'brushedSteel', relief: 'brushedSteel', tint: '#d98a55' },
}

/** Lamps, with their share of the usual brightness: tone mapping turns brighter colors into white. */
const LAMPS = {
  lampWarm: ['glowWhite', 0.8],
  lampCold: ['glowCold', 0.75],
  lampRed: ['glowRed', 0.5],
  lampAmber: ['glowOrange', 0.5],
} as const
const isLamp = (name: string): name is keyof typeof LAMPS => name in LAMPS

/** The part of the environment map that belongs to a room, for reflections that stay in place. */
export interface ReflectionBox {
  min: THREE.Vector3
  max: THREE.Vector3
  center: THREE.Vector3
}

/** Compressed textures shared by all the modelled rooms of a map. */
export class RoomTextures {
  private readonly textures: ReadonlyMap<string, THREE.CompressedTexture>
  private readonly mipmaps = new Map<THREE.CompressedTexture, THREE.CompressedTextureMipmap[]>()

  private constructor(textures: Map<string, THREE.CompressedTexture>) {
    this.textures = textures
    for (const texture of textures.values()) this.mipmaps.set(texture, texture.mipmaps ?? [])
  }

  /** What these materials need. */
  static async load(names: Iterable<string>, loader: KTX2Loader, anisotropy: number): Promise<RoomTextures> {
    const files = new Set<string>()
    for (const name of names) {
      const look = LOOKS[name]
      if (name === 'stains' || name === 'glass') files.add(`${name}-color`)
      else if (look) {
        files.add(`${look.color ?? name}-color`)
        files.add(`${look.relief ?? name}-normal`)
        files.add(`${look.relief ?? name}-orm`)
      } else if (!isLamp(name) && name !== 'text') throw new Error(`Unknown material in a room: ${name}`)
    }
    const textures = new Map<string, THREE.CompressedTexture>()
    await Promise.all(
      Array.from(files, async (file) => {
        const texture = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/materials/${file}.ktx2`)
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping
        texture.anisotropy = anisotropy
        textures.set(file, texture)
      }),
    )
    return new RoomTextures(textures)
  }

  get(name: string): THREE.CompressedTexture {
    return this.textures.get(name)!
  }

  setQuality(high: boolean): void {
    for (const [texture, mipmaps] of this.mipmaps) limitSize(texture, mipmaps, high)
  }

  dispose(): void {
    for (const texture of this.textures.values()) texture.dispose()
  }
}

/** Physically based materials of one modelled room, with its light and its reflections. */
export class RoomMaterials {
  private readonly materials = new Map<string, THREE.Material>()
  private readonly textures: RoomTextures
  private readonly lightMap: THREE.CompressedTexture
  private readonly box: ReflectionBox

  constructor(textures: RoomTextures, lightMap: THREE.CompressedTexture, box: ReflectionBox) {
    this.textures = textures
    this.lightMap = lightMap
    this.box = box
  }

  get(name: string): THREE.Material {
    let material = this.materials.get(name)
    if (!material) {
      material = this.create(name)
      this.materials.set(name, material)
    }
    return material
  }

  /** Letters of the map, drawn by the game in its own atlas. */
  setText(map: THREE.Texture): void {
    this.materials.set('text', this.createOverlay(map, 0.85, 1))
  }

  setEnvironment(texture: THREE.Texture): void {
    for (const material of this.materials.values()) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue
      material.envMap = texture
      material.needsUpdate = true
    }
  }

  setSurfaceDetail(enabled: boolean): void {
    for (const [name, material] of this.materials) {
      const look = LOOKS[name]
      if (!look || !(material instanceof THREE.MeshStandardMaterial)) continue
      if ((material.normalMap !== null) === enabled) continue
      material.normalMap = enabled ? this.textures.get(`${look.relief ?? name}-normal`) : null
      material.needsUpdate = true
    }
  }

  dispose(): void {
    for (const material of this.materials.values()) material.dispose()
    this.lightMap.dispose()
  }

  private create(name: string): THREE.Material {
    if (isLamp(name)) {
      const [glow, share] = LAMPS[name]
      const lamp = createGlowMaterial(glow)
      lamp.color.multiplyScalar(share)
      return lamp
    }
    if (name === 'stains') return this.createOverlay(this.textures.get('stains-color'), 0.7, 0.85)
    if (name === 'glass') return this.createGlass()
    const {
      color = name,
      relief = name,
      tint = '#ffffff',
      brightness = 1,
      depth = 1,
      roughness = 1,
      metalness = 1,
    } = LOOKS[name]!
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(tint).multiplyScalar(brightness),
      map: this.textures.get(`${color}-color`),
      normalMap: this.textures.get(`${relief}-normal`),
      // The V axis of a glTF file points down.
      normalScale: new THREE.Vector2(depth, -depth),
      roughnessMap: this.textures.get(`${relief}-orm`),
      roughness,
      metalness,
      lightMap: this.lightMap,
      lightMapIntensity: LIGHTMAP_RANGE * Math.PI,
    })
    this.patch(material, name === 'concreteFloor')
    return material
  }

  private createOverlay(map: THREE.Texture, roughness: number, opacity: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      map,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness,
      envMapIntensity: 0,
      lightMap: this.lightMap,
      lightMapIntensity: LIGHTMAP_RANGE * Math.PI,
    })
  }

  /** Dirt on a pane: what is behind stays visible, and it catches the light of the room at grazing angles. */
  private createGlass(): THREE.Material {
    return new THREE.MeshStandardMaterial({
      map: this.textures.get('glass-color'),
      color: '#5d4a3c',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.12,
      envMapIntensity: 0.6,
    })
  }

  /**
   * Three changes to the standard material: one read of the packed texture instead of three, large-scale variations
   * that hide the repetition of the textures, and reflections that know the shape and the shadows of the room.
   */
  private patch(material: THREE.MeshStandardMaterial, isFloor: boolean): void {
    const { min, max, center } = this.box
    material.customProgramCacheKey = () => (isFloor ? 'room-floor' : 'room')
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        boxMin: { value: min },
        boxMax: { value: max },
        boxCenter: { value: center },
      })
      shader.vertexShader = replaceEach(shader.vertexShader, {
        '#include <common>': '#include <common>\nvarying vec3 vPlace;',
        '#include <begin_vertex>':
          '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      })
      shader.fragmentShader = replaceEach(shader.fragmentShader, {
        '#include <common>': `#include <common>\n${HELPERS}`,
        '#include <envmap_physical_pars_fragment>': replaceOnce(
          THREE.ShaderChunk.envmap_physical_pars_fragment,
          'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec',
          'reflectVec = followRoom(reflectVec);\nvec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec',
        ),
        '#include <map_fragment>': `
          #include <map_fragment>
          // The texture itself, very enlarged and blurred, compared to its average.
          float average = textureLod(map, vec2(0.5), 12.0).g;
          float patches = saturate(0.5 + (texture2D(map, vMapUv * 0.137, 2.5).g / average - 1.0) * 1.6);
          diffuseColor.rgb *= 0.72 + 0.5 * patches;
        `,
        '#include <metalnessmap_fragment>': `
          float metalnessFactor = metalness * texelRoughness.b;
          ${isFloor ? 'roughnessFactor *= mix(0.28, 1.0, smoothstep(0.12, 0.62, patches));' : 'roughnessFactor *= 0.8 + 0.35 * patches;'}
        `,
        '#include <lights_fragment_begin>': KEY_SHADOW_CHUNK,
        '#include <lights_fragment_maps>': LIGHT,
        '#include <aomap_fragment>': '',
      })
    }
  }
}

const HELPERS = /* glsl */ `
  varying vec3 vPlace;
  uniform vec3 boxMin;
  uniform vec3 boxMax;
  uniform vec3 boxCenter;
  float keyShadow = 1.0;

  // The environment was captured from one point: aim at what the reflection really meets.
  vec3 followRoom(vec3 direction) {
    vec3 place = clamp(vPlace, boxMin + 0.1, boxMax - 0.1);
    vec3 far = (mix(boxMin, boxMax, step(0.0, direction)) - place) / (direction + 1e-5 * (step(0.0, direction) * 2.0 - 1.0));
    return place + direction * min(far.x, min(far.y, far.z)) - boxCenter;
  }
`

const LIGHT = /* glsl */ `
  float occlusion = texelRoughness.r;
  vec3 baked = texture2D(lightMap, vLightMapUv).rgb * lightMapIntensity;
  irradiance += baked * occlusion * ${SHADOWED_BAKED_LIGHT};
  #ifdef USE_ENVMAP
    // A dark corner has nothing to reflect.
    float reach = smoothstep(0.0, 1.3, dot(baked, vec3(0.3, 0.6, 0.1)));
    radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * occlusion * mix(0.12, 1.0, reach);
  #endif
`
