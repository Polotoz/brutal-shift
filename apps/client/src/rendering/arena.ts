import {
  buildMapSurfaces,
  layoutFingerprint,
  lightingFingerprint,
  lightmapUv,
  splitByVolumes,
  type MapDefinition,
  type MapSurfaces,
  type MaterialId,
  type Surface,
} from '@brutal-shift/shared'
import * as THREE from 'three'
import { createDecalAtlas, type DecalAtlas } from './decalAtlas.ts'
import { FloorLight } from './floorLight.ts'
import { MaterialLibrary, tileSize } from './materials.ts'
import type { RoomTextures } from './roomMaterials.ts'
import { Rooms } from './rooms.ts'

export interface Arena {
  group: THREE.Group
  materials: MaterialLibrary
  /** The parts of the map that were modelled. */
  rooms: Rooms
  floorLight: FloorLight
  /** The painted texts, shared by the walls and the rooms. */
  lettering: THREE.Texture
}

/** Builds the static world: one merged mesh per material. */
export async function createArena(
  map: MapDefinition,
  textures: RoomTextures,
  gl: THREE.WebGLRenderer,
): Promise<Arena> {
  const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
  const layout = buildMapSurfaces(map)
  const atlas = createDecalAtlas(map.decals, anisotropy)
  const [lightMap, rooms] = await Promise.all([
    loadLightmap(map, layout),
    Rooms.load(map, atlas, textures, gl),
  ])
  const materials = new MaterialLibrary(lightMap, anisotropy)
  const group = new THREE.Group()

  const modelled = (map.rooms ?? []).flatMap(({ volumes }) => volumes)
  const drawn = splitByVolumes(layout.surfaces, modelled).outside
  const byMaterial = Map.groupBy(drawn, (s) => s.material)
  for (const [id, surfaces] of byMaterial) {
    const material = id === 'decal' ? materials.createDecalMaterial(atlas.texture) : materials.get(id)
    const mesh = new THREE.Mesh(mergeSurfaces(surfaces, id, layout, atlas), material)
    mesh.matrixAutoUpdate = false
    mesh.receiveShadow = true
    if (id === 'decal') mesh.renderOrder = 1
    group.add(mesh)
  }
  group.add(rooms.group)
  const floorLight = new FloorLight(layout, lightMap.image as HTMLImageElement)
  return { group, materials, rooms, floorLight, lettering: atlas.texture }
}

async function loadLightmap(map: MapDefinition, layout: MapSurfaces): Promise<THREE.Texture> {
  const base = `${import.meta.env.BASE_URL}assets/maps/${map.id}`
  const [texture, response] = await Promise.all([
    new THREE.TextureLoader().loadAsync(`${base}.png`),
    fetch(`${base}.json`),
  ])
  const baked = (await response.json()) as { fingerprint: string; layout: string }
  if (baked.fingerprint !== lightingFingerprint(map)) {
    console.warn(`The lightmap of ${map.id} is outdated: run "pnpm bake".`)
  }
  if (baked.layout !== layoutFingerprint(layout)) {
    throw new Error(`The lightmap of ${map.id} does not match the map: run "pnpm bake".`)
  }
  texture.flipY = false
  texture.channel = 1
  texture.colorSpace = THREE.SRGBColorSpace
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  return texture
}

function mergeSurfaces(
  surfaces: Surface[],
  id: MaterialId | 'decal',
  { width, height }: MapSurfaces,
  atlas: DecalAtlas,
): THREE.BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const lightUvs: number[] = []
  const indices: number[] = []
  const repeat = id === 'decal' ? 1 : 1 / tileSize(id)
  for (const surface of surfaces) {
    const base = positions.length / 3
    surface.vertices.forEach((p, i) => {
      const n = surface.normals[i]!
      const [u, v] = surface.uvs[i]!
      positions.push(p.x, p.y, p.z)
      normals.push(n.x, n.y, n.z)
      if (surface.decal >= 0) {
        const [u0, v0, u1, v1] = atlas.rectangles[surface.decal]!
        uvs.push(u0 + (u1 - u0) * u, v0 + (v1 - v0) * v)
      } else {
        uvs.push(u * repeat, v * repeat)
      }
      lightUvs.push(...lightmapUv(surface, p, width, height))
    })
    for (let i = 1; i + 1 < surface.vertices.length; i++) indices.push(base, base + i, base + i + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('uv1', new THREE.Float32BufferAttribute(lightUvs, 2))
  geometry.setIndex(indices)
  return geometry
}
