import { LIGHTMAP_RANGE, lightmapUv, type MapSurfaces, type Surface, type Vec3 } from '@brutal-shift/shared'
import * as THREE from 'three'

interface Floor {
  surface: Surface
  /** Of its corners, seen from above. */
  bounds: THREE.Box2
}

/** Light received by the floor, read from the lightmap: the weapon in hand takes the light of the place. */
export class FloorLight {
  private readonly floors: Floor[]
  private readonly pixels: ImageData

  constructor(layout: MapSurfaces, image: CanvasImageSource) {
    const { width, height } = layout
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, 0)
    this.pixels = context.getImageData(0, 0, width, height)
    this.floors = layout.surfaces
      .filter(({ chart, decal, normals }) => chart !== null && decal < 0 && normals[0]!.y > 0.7)
      .map((surface) => ({
        surface,
        bounds: new THREE.Box2().setFromPoints(surface.vertices.map(({ x, z }) => new THREE.Vector2(x, z))),
      }))
  }

  /** Under `eye`, in the units of the lightmap. Unchanged when there is nothing below. */
  read(eye: Vec3, color: THREE.Color): THREE.Color {
    const above = new THREE.Vector2(eye.x, eye.z)
    let highest = -Infinity
    let found: Surface | undefined
    for (const { surface, bounds } of this.floors) {
      if (!bounds.containsPoint(above)) continue
      const height = heightAt(surface, eye)
      if (height === null || height > eye.y || height <= highest) continue
      highest = height
      found = surface
    }
    if (!found) return color
    const { width, height, data } = this.pixels
    const [u, v] = lightmapUv(found, { x: eye.x, y: highest, z: eye.z }, width, height)
    const at = (Math.floor(v * height) * width + Math.floor(u * width)) * 4
    return color
      .setRGB(data[at]! / 255, data[at + 1]! / 255, data[at + 2]! / 255, THREE.SRGBColorSpace)
      .multiplyScalar(LIGHTMAP_RANGE)
  }
}

/** Height of a convex floor at a vertical, or null beside it. */
function heightAt({ vertices, normals }: Surface, { x, z }: Vec3): number | null {
  let side = 0
  for (const [i, a] of vertices.entries()) {
    const b = vertices[(i + 1) % vertices.length]!
    const turn = (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)
    if (turn * side < 0) return null
    if (turn !== 0) side = turn
  }
  const [origin] = vertices
  const n = normals[0]!
  return origin!.y - (n.x * (x - origin!.x) + n.z * (z - origin!.z)) / n.y
}
