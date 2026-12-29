import { lightingFingerprint, type MapDefinition, type ModelledRoom, type Volume } from '@brutal-shift/shared'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { DecalAtlas } from './decalAtlas.ts'
import { RoomMaterials, RoomTextures } from './roomMaterials.ts'
import { createTextureLoader } from './textureLoader.ts'

/** Beyond this distance, in meters, bolts and rivets are smaller than a pixel or two. */
const DETAIL_DISTANCE = 11

interface Room {
  group: THREE.Group
  materials: RoomMaterials
  volumes: THREE.Box3[]
  details: { object: THREE.Object3D; bounds: THREE.Box3 }[]
  opaque: THREE.Mesh[]
}

/** The rooms of a map modelled in Blender, drawn instead of its brushes. See docs/VISUAL_PIPELINE.md. */
export class Rooms {
  readonly group = new THREE.Group()
  private readonly rooms: Room[]
  private readonly textures: RoomTextures
  private hasDetail = true

  private constructor(rooms: Room[], textures: RoomTextures) {
    this.rooms = rooms
    this.textures = textures
    for (const { group } of rooms) this.group.add(group)
  }

  static async load(map: MapDefinition, atlas: DecalAtlas, gl: THREE.WebGLRenderer): Promise<Rooms> {
    const definitions = map.rooms ?? []
    const loader = createTextureLoader(gl)
    try {
      const files = await Promise.all(
        definitions.map(async (room) => {
          const base = `${import.meta.env.BASE_URL}assets/rooms/${room.id}`
          const [model, lightMap, baked] = await Promise.all([
            new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}.glb`),
            loader.loadAsync(`${base}.ktx2`),
            fetch(`${base}.json`).then((response) => response.json() as Promise<{ fingerprint: string }>),
          ])
          if (baked.fingerprint !== lightingFingerprint(map))
            console.warn(
              `The room ${room.id} is older than its map: build it again, see docs/VISUAL_PIPELINE.md.`,
            )
          lightMap.channel = 1
          lightMap.generateMipmaps = false
          lightMap.minFilter = THREE.LinearFilter
          return { room, scene: model.scene, lightMap }
        }),
      )
      const names = new Set(files.flatMap(({ scene }) => meshesOf(scene).map(materialName)))
      const textures = await RoomTextures.load(names, loader, Math.min(8, gl.capabilities.getMaxAnisotropy()))
      return new Rooms(
        files.map(({ room, scene, lightMap }) => createRoom(room, scene, lightMap, textures, atlas)),
        textures,
      )
    } finally {
      loader.dispose()
    }
  }

  update(eye: THREE.Vector3): void {
    for (const { volumes, opaque, details } of this.rooms) {
      // The room around the player first: it hides most of the others, which then cost little.
      const order = volumes.some((volume) => volume.containsPoint(eye)) ? -1 : 0
      for (const mesh of opaque) mesh.renderOrder = order
      for (const { object, bounds } of details)
        object.visible = this.hasDetail && bounds.distanceToPoint(eye) < DETAIL_DISTANCE
    }
  }

  /** One for each room, in the order of the map. */
  setEnvironments(environments: THREE.Texture[]): void {
    this.rooms.forEach(({ materials }, i) => materials.setEnvironment(environments[i]!))
  }

  /** Relief, and the small things. */
  setSurfaceDetail(enabled: boolean): void {
    this.hasDetail = enabled
    for (const { materials } of this.rooms) materials.setSurfaceDetail(enabled)
  }

  setTextureQuality(high: boolean): void {
    this.textures.setQuality(high)
  }

  dispose(): void {
    for (const { group, materials } of this.rooms) {
      for (const mesh of meshesOf(group)) mesh.geometry.dispose()
      materials.dispose()
    }
    this.textures.dispose()
  }
}

const materialName = (mesh: THREE.Mesh) => (mesh.material as THREE.Material).name
const boxOf = ({ min, max }: Volume) => new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max))

function meshesOf(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = []
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) meshes.push(node as THREE.Mesh)
  })
  return meshes
}

function createRoom(
  room: ModelledRoom,
  scene: THREE.Group,
  lightMap: THREE.CompressedTexture,
  textures: RoomTextures,
  atlas: DecalAtlas,
): Room {
  const volumes = room.volumes.map(boxOf)
  const { min, max } = volumes[0]!
  const materials = new RoomMaterials(textures, lightMap, {
    min,
    max,
    center: new THREE.Vector3(...room.reflections),
  })
  materials.setText(atlas.texture)
  const opaque: THREE.Mesh[] = []
  for (const mesh of meshesOf(scene)) {
    const name = materialName(mesh)
    if (name === 'text') placeText(mesh.geometry, atlas)
    mesh.material = materials.get(name)
    mesh.receiveShadow = true
    const order = { stains: 1, text: 2, glass: 3 }[name]
    if (order) mesh.renderOrder = order
    else opaque.push(mesh)
  }
  const group = new THREE.Group().add(...scene.children)
  group.updateMatrixWorld(true)
  group.traverse((node) => (node.matrixAutoUpdate = false))
  const details = group.children
    .filter(({ name }) => name.startsWith('detail'))
    .map((object) => ({ object, bounds: new THREE.Box3().setFromObject(object) }))
  return { group, materials, volumes, details, opaque }
}

/** Blender only knows the number of each text, stored in the whole part of U. See `text` in art/blender. */
function placeText(geometry: THREE.BufferGeometry, atlas: DecalAtlas): void {
  const uv = geometry.getAttribute('uv')
  const placed = new Float32Array(uv.count * 2)
  for (let i = 0; i < uv.count; i++) {
    const index = Math.floor((uv.getX(i) + 0.5) / 2)
    const [u0, v0, u1, v1] = atlas.rectangles[index]!
    placed[i * 2] = u0 + (u1 - u0) * (uv.getX(i) - index * 2)
    placed[i * 2 + 1] = v0 + (v1 - v0) * (1 - uv.getY(i))
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(placed, 2))
}
