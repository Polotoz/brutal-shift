import {
  OPERATOR_IDS,
  WEAPON_IDS,
  type OperatorId,
  type Vec3Tuple,
  type WeaponId,
} from '@brutal-shift/shared'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { createTextureLoader, limitSize } from './textureLoader.ts'

/*
 * Original weapons, modelled in art/blender/weapons.py, in meters. They point toward -Z, with the grip near the origin.
 * Operators, the players seen by others, come from operators.py, targets and supplies from props.py. See docs/VISUAL_PIPELINE.md.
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

/** What moves in the arena is not in the lightmap and must stand out. */
const ARENA_BRIGHTNESS = 2.4
/** Around the feet of an operator, in the space of the model. */
const REACH = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9)
/** Operators and supplies would get lost in dark halls. */
const LOUD_BRIGHTNESS = 4.2
const TEXTURES = ['color', 'normal', 'orm'] as const

type Detail = 'near' | 'far'
const PROPS = ['target', 'canister', 'plate', 'crate'] as const
export type PropName = (typeof PROPS)[number]
type Name = WeaponId | OperatorId | PropName | 'hands'
export type PartName = 'body' | 'slide' | 'glow'
/** Models which stand in the arena. */
const FAR_NAMES = [...WEAPON_IDS, ...OPERATOR_IDS, ...PROPS]
const isWeapon = (name: Name): boolean => WEAPON_IDS.some((each) => each === name)

/** Models and materials of weapons, operators and props, shared by everyone. */
export class Arsenal {
  private readonly scenes = new Map<string, THREE.Group>()
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>()
  private readonly normalMaps = new Map<string, THREE.CompressedTexture>()
  private readonly mipmaps = new Map<THREE.CompressedTexture, THREE.CompressedTextureMipmap[]>()
  private readonly glow: THREE.MeshBasicMaterial
  private readonly glows = new Map<string, THREE.MeshBasicMaterial>()

  constructor(glow: THREE.MeshBasicMaterial) {
    this.glow = glow
  }

  async load(gl: THREE.WebGLRenderer): Promise<void> {
    const textures = createTextureLoader(gl)
    const models = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
    try {
      await Promise.all(
        [...FAR_NAMES, 'hands' as const].map(async (name) => {
          const details: Detail[] = name === 'hands' ? ['near'] : isWeapon(name) ? ['near', 'far'] : ['far']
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

  /** A player seen by others: painted plates and lights in their color. Its bones have names. */
  createOperator(id: OperatorId, color: string): THREE.Group {
    const root = clone(this.scenes.get(`${id} far`)!) as THREE.Group
    const body = this.materials.get(`${id} far`)!
    const materials = { body, slide: this.painted(id, color), glow: this.glowing(color) }
    let skeleton: THREE.Skeleton | undefined
    for (const [name, material] of Object.entries(materials)) {
      const mesh = root.getObjectByName(name)
      if (!(mesh instanceof THREE.SkinnedMesh)) throw new Error(`The model of ${id} has no ${name}.`)
      mesh.material = material
      // All parts have the same bones: one copy to send instead of three.
      mesh.skeleton = skeleton ??= mesh.skeleton
      mesh.castShadow = name !== 'glow'
      // Whatever the pose, lying included. Never measured again: that would read every vertex.
      mesh.boundingSphere = REACH.clone()
    }
    return root
  }

  partsOf(name: PropName): PartName[] {
    const scene = this.scenes.get(`${name} far`)!
    return (['body', 'slide', 'glow'] as const).filter((part) => scene.getObjectByName(part))
  }

  /** The lamps of someone who has just died: nobody must take a body for an opponent. */
  turnOff(operator: THREE.Object3D): void {
    const lamps = operator.getObjectByName('glow')
    if (lamps instanceof THREE.SkinnedMesh) lamps.material = this.glowing('#1c1a18')
  }

  /** Kept: there are as many as colors of players. */
  private painted(id: OperatorId, color: string): THREE.MeshStandardMaterial {
    const key = `${id} far ${color}`
    let material = this.materials.get(key)
    if (!material) {
      material = this.materials.get(`${id} far`)!.clone()
      material.color.multiply(new THREE.Color(color))
      this.materials.set(key, material)
    }
    return material
  }

  private glowing(color: string): THREE.MeshBasicMaterial {
    let material = this.glows.get(color)
    if (!material) {
      material = this.glow.clone()
      material.color.multiply(new THREE.Color(color))
      this.glows.set(color, material)
    }
    return material
  }

  /** What metals reflect in the arena. The weapon in hand has its own scene, with its own reflections. */
  setEnvironment(texture: THREE.Texture): void {
    for (const [key, material] of this.materials) {
      if (!key.includes(' far')) continue
      material.envMap = texture
      material.needsUpdate = true
    }
  }

  setSurfaceDetail(enabled: boolean): void {
    for (const [key, material] of this.materials) {
      if ((material.normalMap !== null) === enabled) continue
      material.normalMap = enabled ? this.normalMaps.get(key.split(' ')[0]!)! : null
      material.needsUpdate = true
    }
  }

  setTextureQuality(high: boolean): void {
    for (const [texture, mipmaps] of this.mipmaps) limitSize(texture, mipmaps, high)
  }

  part(name: Name, detail: Detail, part: PartName): THREE.Mesh {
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
    far.color.setScalar(isWeapon(name) || name === 'target' ? ARENA_BRIGHTNESS : LOUD_BRIGHTNESS)
    this.materials.set(`${name} near`, near).set(`${name} far`, far)
  }
}

const address = (file: string): string => `${import.meta.env.BASE_URL}assets/weapons/${file}`
