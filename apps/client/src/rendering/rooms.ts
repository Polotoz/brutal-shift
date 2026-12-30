import { lightingFingerprint, type MapDefinition, type ModelledRoom, type Volume } from '@brutal-shift/shared'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { DecalAtlas } from './decalAtlas.ts'
import { Doorways } from './doorways.ts'
import { RoomMaterials, RoomTextures } from './roomMaterials.ts'
import { createTextureLoader } from './textureLoader.ts'

/** Beyond this distance, in meters, bolts and rivets are smaller than a pixel or two. */
const DETAIL_DISTANCE = 11
/**
 * Fills the depth buffer before the colors, so that the slow materials only run where they are seen. On integrated
 * graphics, this saves 2 ms out of 15. A little farther than the truth: the vertices are not rounded the same way.
 */
const DEPTH_ONLY = new THREE.MeshBasicMaterial({
  colorWrite: false,
  fog: false,
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 2,
})

interface Room {
  group: THREE.Group
  materials: RoomMaterials
  volumes: THREE.Box3[]
  details: { object: THREE.Object3D; bounds: THREE.Box3 }[]
  opaque: THREE.Mesh[]
  depths: THREE.Group
}

/** The rooms of a map modelled in Blender, drawn instead of its brushes. See docs/VISUAL_PIPELINE.md. */
export class Rooms {
  readonly group = new THREE.Group()
  private readonly rooms: Room[]
  private readonly textures: RoomTextures
  private readonly doorways: Doorways
  private hasDetail = true

  private constructor(rooms: Room[], textures: RoomTextures, doorways: Doorways) {
    this.rooms = rooms
    this.doorways = doorways
    this.textures = textures
    for (const { group } of rooms) this.group.add(group)
  }

  static async load(
    map: MapDefinition,
    atlas: DecalAtlas,
    textures: RoomTextures,
    gl: THREE.WebGLRenderer,
  ): Promise<Rooms> {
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
      await textures.load(names, loader, Math.min(8, gl.capabilities.getMaxAnisotropy()))
      return new Rooms(
        files.map(({ room, scene, lightMap }) => createRoom(room, scene, lightMap, textures, atlas)),
        textures,
        new Doorways(map),
      )
    } finally {
      loader.dispose()
    }
  }

  update(camera: THREE.PerspectiveCamera): void {
    const eye = camera.position
    const visible = this.doorways.visibleFrom(camera)
    this.rooms.forEach(({ group, volumes, opaque, depths, details }, i) => {
      group.visible = visible.has(i)
      if (!group.visible) return
      // The room around the player first: it hides most of the others, which then cost little.
      const isHere = volumes.some((volume) => volume.containsPoint(eye))
      const order = isHere ? -1 : 0
      depths.visible = isHere
      for (const mesh of opaque) mesh.renderOrder = order
      for (const { object, bounds } of details)
        object.visible = this.hasDetail && bounds.distanceToPoint(eye) < DETAIL_DISTANCE
    })
  }

  /** For its reflections, a room only needs itself and those next to it, without the small things. Until `update`. */
  showAround(room: number): void {
    this.rooms.forEach(({ group, details }, i) => {
      group.visible =
        i === room || this.doorways.doorways.some(({ rooms }) => rooms.includes(i) && rooms.includes(room))
      for (const { object } of details) object.visible = false
    })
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
  }
}

const isDetail = ({ name }: THREE.Object3D): boolean => name.startsWith('detail')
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
  scene.updateMatrixWorld(true)
  for (const mesh of meshesOf(scene)) {
    const name = materialName(mesh)
    if (name === 'text') placeText(mesh.geometry, atlas)
    mesh.material = materials.get(name)
    mesh.receiveShadow = true
    const order = { stains: 1, text: 2, glass: 3 }[name]
    if (order) mesh.renderOrder = order
    else opaque.push(mesh)
  }
  const large = opaque.filter((mesh) => !isDetail(mesh) && !isDetail(mesh.parent!))
  const depths = new THREE.Group().add(
    ...[...Map.groupBy(large, ({ parent }) => parent).values()].map((part) => {
      const depth = new THREE.Mesh(mergeShapes(part), DEPTH_ONLY)
      depth.renderOrder = -2
      return depth
    }),
  )
  const group = new THREE.Group().add(...scene.children, depths)
  group.updateMatrixWorld(true)
  group.traverse((node) => (node.matrixAutoUpdate = false))
  const details = group.children
    .filter(isDetail)
    .map((object) => ({ object, bounds: new THREE.Box3().setFromObject(object) }))
  return { group, materials, volumes, details, opaque, depths }
}

/**
 * Everything in one draw call: without colors, the materials do not matter. Do not merge the colors as well with
 * `BatchedMesh`: fewer calls, but each costs more, and frames took 1.5 ms longer.
 */
function mergeShapes(meshes: THREE.Mesh[]): THREE.BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  const vertex = new THREE.Vector3()
  for (const { geometry, matrixWorld } of meshes) {
    const first = positions.length / 3
    const { position } = geometry.attributes
    for (let i = 0; i < position!.count; i++) {
      const { x, y, z } = vertex.fromBufferAttribute(position!, i).applyMatrix4(matrixWorld)
      positions.push(x, y, z)
    }
    for (const index of geometry.index!.array) indices.push(first + index)
  }
  return new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    .setIndex(new THREE.Uint32BufferAttribute(indices, 1))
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
