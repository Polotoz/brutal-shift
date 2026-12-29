import { WEAPON_IDS, type Vec3Tuple, type WeaponId } from '@brutal-shift/shared'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { createTextureLoader, limitSize } from './textureLoader.ts'

/*
 * Original weapons, modelled in art/blender/weapons.py, in meters. They point toward -Z, with the grip near the origin.
 * See docs/VISUAL_PIPELINE.md.
 */

export interface WeaponModel {
  group: THREE.Group
  /** Pieces pushed back by each shot. */
  slide: THREE.Group
  muzzle: THREE.Vector3
  /** Where the left hand holds it. */
  support: THREE.Vector3
}

/** Color of the energy of each weapon: ammunition crates, item rings. */
export const WEAPON_GLOW: Record<WeaponId, string> = {
  riveter: '#ff6a16',
  demolisher: '#ff5a10',
  lancer: '#7fd4f0',
  breacher: '#ff3020',
  arc9: '#8f9cff',
  foundry: '#ffc22e',
}

/** Weapons of the arena are not in the lightmap and must stand out. */
const ARENA_BRIGHTNESS = 2.4
const TEXTURES = ['color', 'normal', 'orm'] as const

type Detail = 'near' | 'far'
type Name = WeaponId | 'hands'

/** Models and materials of the weapons, shared by everyone who holds one. */
export class Arsenal {
  private readonly scenes = new Map<string, THREE.Group>()
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>()
  private readonly normalMaps = new Map<Name, THREE.CompressedTexture>()
  private readonly mipmaps = new Map<THREE.CompressedTexture, THREE.CompressedTextureMipmap[]>()
  private readonly glow: THREE.Material

  constructor(glow: THREE.Material) {
    this.glow = glow
  }

  async load(gl: THREE.WebGLRenderer): Promise<void> {
    const textures = createTextureLoader(gl)
    const models = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
    try {
      await Promise.all(
        [...WEAPON_IDS, 'hands' as const].map(async (name) => {
          const details: Detail[] = name === 'hands' ? ['near'] : ['near', 'far']
          await Promise.all([
            this.loadMaterials(name, textures, anisotropy),
            ...details.map(async (detail) => {
              const file = `${name}${detail === 'far' ? '-far' : ''}`
              this.scenes.set(`${name} ${detail}`, (await models.loadAsync(address(`${file}.glb`))).scene)
            }),
          ])
        }),
      )
    } finally {
      textures.dispose()
    }
  }

  /** `near` is for the hands of the player, `far` for the arena. */
  create(id: WeaponId, detail: Detail): WeaponModel {
    const { userData } = this.scenes.get(`${id} ${detail}`)!
    const { muzzle, support } = userData as Record<'muzzle' | 'support', Vec3Tuple>
    const slide = new THREE.Group().add(this.part(id, detail, 'slide'))
    const group = new THREE.Group().add(this.part(id, detail, 'body'), this.part(id, detail, 'glow'), slide)
    return { group, slide, muzzle: new THREE.Vector3(...muzzle), support: new THREE.Vector3(...support) }
  }

  /** The right hand fits every grip, the origin of the left one goes to `support`. */
  createHands(): { right: THREE.Object3D; left: THREE.Object3D } {
    // Named by the export like the parts of a weapon.
    const left = new THREE.Group().add(this.part('hands', 'near', 'slide'))
    return { right: this.part('hands', 'near', 'body'), left }
  }

  /** What metals reflect in the arena. The weapon in hand has its own scene, with its own reflections. */
  setEnvironment(texture: THREE.Texture): void {
    for (const id of WEAPON_IDS) {
      const material = this.materials.get(`${id} far`)!
      material.envMap = texture
      material.needsUpdate = true
    }
  }

  setSurfaceDetail(enabled: boolean): void {
    for (const [name, normalMap] of this.normalMaps) {
      for (const detail of ['near', 'far']) {
        const material = this.materials.get(`${name} ${detail}`)!
        if ((material.normalMap !== null) === enabled) continue
        material.normalMap = enabled ? normalMap : null
        material.needsUpdate = true
      }
    }
  }

  setTextureQuality(high: boolean): void {
    for (const [texture, mipmaps] of this.mipmaps) limitSize(texture, mipmaps, high)
  }

  private part(name: Name, detail: Detail, part: 'body' | 'slide' | 'glow'): THREE.Object3D {
    const source = this.scenes.get(`${name} ${detail}`)!.getObjectByName(part)
    if (!(source instanceof THREE.Mesh)) throw new Error(`The model of ${name} has no ${part}.`)
    const mesh = source.clone() as THREE.Mesh
    mesh.material = part === 'glow' ? this.glow : this.materials.get(`${name} ${detail}`)!
    mesh.castShadow = detail === 'far' && part !== 'glow'
    return mesh
  }

  private async loadMaterials(name: Name, loader: KTX2Loader, anisotropy: number): Promise<void> {
    const [map, normalMap, packed] = await Promise.all(
      TEXTURES.map(async (kind) => {
        const texture = await loader.loadAsync(address(`${name}-${kind}.ktx2`))
        texture.anisotropy = anisotropy
        this.mipmaps.set(texture, texture.mipmaps ?? [])
        return texture
      }),
    )
    this.normalMaps.set(name, normalMap!)
    const near = new THREE.MeshStandardMaterial({
      map: map!,
      normalMap: normalMap!,
      // The V axis of a glTF file points down.
      normalScale: new THREE.Vector2(1, -1),
      aoMap: packed!,
      roughnessMap: packed!,
      metalnessMap: packed!,
      roughness: 1,
      metalness: 1,
    })
    const far = near.clone()
    far.color.setScalar(ARENA_BRIGHTNESS)
    this.materials.set(`${name} near`, near).set(`${name} far`, far)
  }
}

const address = (file: string): string => `${import.meta.env.BASE_URL}assets/weapons/${file}`
