import { cross, dot, fromTuple, length, normalize, subtract, vec3, type Vec3 } from '../types/vec3.ts'
import { brushFaces, type Face } from './geometry.ts'
import type { Brush, MapDefinition, MaterialId, Volume } from './types.ts'

/** Meters covered by one lightmap texel. */
export const LIGHTMAP_TEXEL = 0.25
export const LIGHTMAP_WIDTH = 2048
/** Brightest baked value. Stored as sRGB-encoded value / LIGHTMAP_RANGE in 8 bits. */
export const LIGHTMAP_RANGE = 8
const PADDING = 2

/** Rectangle of the lightmap owned by one surface, in texels, without padding. */
export interface Chart {
  x: number
  y: number
  width: number
  height: number
}

/** A visible polygon with its texture coordinates and lightmap chart. */
export interface Surface {
  material: MaterialId | 'decal'
  /** Index in MapDefinition.decals when material is 'decal'. */
  decal: number
  /** Index in MapDefinition.brushes otherwise. */
  brush: number
  vertices: Vec3[]
  normals: Vec3[]
  /** World-space texture coordinates in meters, or 0..1 for decals. */
  uvs: [number, number][]
  /** Null for emissive surfaces, which receive no light. */
  chart: Chart | null
  /** Chart plane: world position = origin + u * s + v * t, s and t in meters. */
  origin: Vec3
  u: Vec3
  v: Vec3
  size: [number, number]
}

export interface MapSurfaces {
  surfaces: Surface[]
  width: number
  height: number
}

/**
 * Turns a map into renderable surfaces, dropping the ones nobody can see. Deterministic: the baker
 * and the client must agree on every chart.
 */
export function buildMapSurfaces(map: MapDefinition): MapSurfaces {
  const solids = map.brushes.filter((b) => !b.decorative && b.type !== 'cylinder').map(toSolid)
  const surfaces: Surface[] = []
  map.brushes.forEach((brush, index) => {
    for (const f of brushFaces(brush)) {
      if (isVisible(f, solids, map.bounds)) surfaces.push({ ...faceSurface(f), brush: index })
    }
  })
  map.decals.forEach((decal, index) => {
    const normal = fromTuple(decal.normal)
    const up = fromTuple(decal.up)
    const right = cross(up, normal)
    const [x, y, z] = decal.position
    const corner = (sx: number, sy: number): Vec3 =>
      vec3(
        x + right.x * sx * decal.width + up.x * sy * decal.height,
        y + right.y * sx * decal.width + up.y * sy * decal.height,
        z + right.z * sx * decal.width + up.z * sy * decal.height,
      )
    const vertices = [corner(-0.5, -0.5), corner(0.5, -0.5), corner(0.5, 0.5), corner(-0.5, 0.5)]
    const surface = faceSurface({ vertices, normal, material: 'concrete' })
    surface.material = 'decal'
    surface.decal = index
    surface.uvs = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
    surfaces.push(surface)
  })
  return { surfaces, width: LIGHTMAP_WIDTH, height: packCharts(surfaces) }
}

/** Cuts surfaces at the limits of the volumes, which must not overlap. Decals belong where their center is. */
export function splitByVolumes(
  surfaces: readonly Surface[],
  volumes: readonly Volume[],
): { inside: Surface[]; outside: Surface[] } {
  const inside: Surface[] = []
  const outside: Surface[] = []
  for (const surface of surfaces) {
    if (surface.decal >= 0) {
      const [a, , c] = surface.vertices as [Vec3, Vec3, Vec3]
      const center = [(a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2] as const
      const isIn = volumes.some(({ min, max }) => center.every((v, i) => v > min[i]! && v < max[i]!))
      ;(isIn ? inside : outside).push(surface)
      continue
    }
    let remaining = [surface]
    for (const { min, max } of volumes) {
      const next: Surface[] = []
      for (let piece of remaining) {
        const cut: Surface[] = []
        let isIn = true
        for (const [axis, i] of [
          ['x', 0],
          ['y', 1],
          ['z', 2],
        ] as const) {
          for (const [limit, sign] of [
            [min[i]!, 1],
            [max[i]!, -1],
          ] as const) {
            const side = (p: Vec3) => sign * (p[axis] - limit)
            // A surface lying on the limit belongs to the side it faces.
            const isOnLimit = piece.vertices.every((p) => Math.abs(side(p)) <= 1e-6)
            const facesIn = piece.normals[0]![axis] * sign > 0
            const kept = isOnLimit ? (facesIn ? piece : null) : clip(piece, side)
            const removed = isOnLimit ? (facesIn ? null : piece) : clip(piece, (p) => -side(p))
            if (removed) cut.push(removed)
            if (!kept) {
              isIn = false
              break
            }
            piece = kept
          }
          if (!isIn) break
        }
        if (isIn) inside.push(piece)
        next.push(...cut)
      }
      remaining = next
    }
    outside.push(...remaining)
  }
  return { inside, outside }
}

/** Part of a convex polygon where `side` is positive. Null when there is none. */
function clip(surface: Surface, side: (p: Vec3) => number): Surface | null {
  const { vertices, normals, uvs } = surface
  const distances = vertices.map(side)
  if (distances.every((d) => d >= -1e-6)) return distances.some((d) => d > 1e-6) ? surface : null
  if (distances.every((d) => d <= 1e-6)) return null
  const result: Pick<Surface, 'vertices' | 'normals' | 'uvs'> = { vertices: [], normals: [], uvs: [] }
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  const mixVectors = (a: Vec3, b: Vec3, t: number) =>
    vec3(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t))
  vertices.forEach((p, i) => {
    const j = (i + 1) % vertices.length
    const [d, e] = [distances[i]!, distances[j]!]
    if (d >= 0) {
      result.vertices.push(p)
      result.normals.push(normals[i]!)
      result.uvs.push(uvs[i]!)
    }
    if (d < 0 === e < 0 || d === 0 || e === 0) return
    const t = d / (d - e)
    result.vertices.push(mixVectors(p, vertices[j]!, t))
    result.normals.push(normalize(mixVectors(normals[i]!, normals[j]!, t)))
    result.uvs.push([mix(uvs[i]![0], uvs[j]![0], t), mix(uvs[i]![1], uvs[j]![1], t)])
  })
  return result.vertices.length < 3 ? null : { ...surface, ...result }
}

/** Lightmap coordinates (0..1) of a point lying on the surface. */
export function lightmapUv(surface: Surface, point: Vec3, width: number, height: number): [number, number] {
  const { chart, origin, u, v, size } = surface
  if (!chart) return [0, 0]
  const offset = subtract(point, origin)
  // Chart edges land on texel centers so that bilinear filtering never leaves the chart.
  const s = chart.x + 0.5 + (dot(offset, u) / size[0]) * (chart.width - 1)
  const t = chart.y + 0.5 + (dot(offset, v) / size[1]) * (chart.height - 1)
  return [s / width, t / height]
}

/** Changes whenever the baked lightmap becomes outdated. */
export function lightingFingerprint(map: MapDefinition): string {
  const text = JSON.stringify([
    map.brushes,
    map.decals.map((d) => ({ ...d, text: '', color: '' })),
    map.bakedLights,
  ])
  return fingerprint(text)
}

/** Identifies the position of every chart: the client must compute the same layout as the baker. */
export const layoutFingerprint = ({ surfaces }: MapSurfaces): string =>
  fingerprint(surfaces.map(({ chart: c }) => (c ? `${c.x},${c.y},${c.width},${c.height}` : '-')).join(';'))

/** Short summary of a text, to notice changes. Not a protection. */
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function faceSurface({ vertices, normal, smoothNormals, uOffset, material }: Face): Surface {
  // Texture axes: horizontal tangent on walls, world X/Z on floors, so that textures align everywhere.
  const flat = Math.abs(normal.y) > 0.7
  const u = flat
    ? normalize(cross(vec3(0, 0, normal.y > 0 ? -1 : 1), normal))
    : normalize(cross(vec3(0, 1, 0), normal))
  const v = cross(normal, u)
  const s = vertices.map((p) => dot(p, u))
  const t = vertices.map((p) => dot(p, v))
  const minS = Math.min(...s)
  const minT = Math.min(...t)
  const size: [number, number] = [Math.max(...s) - minS, Math.max(...t) - minT]
  const base = vertices[0]!
  const origin = vec3(
    base.x + u.x * (minS - s[0]!) + v.x * (minT - t[0]!),
    base.y + u.y * (minS - s[0]!) + v.y * (minT - t[0]!),
    base.z + u.z * (minS - s[0]!) + v.z * (minT - t[0]!),
  )
  const texels = (meters: number) => Math.max(2, Math.ceil(meters / LIGHTMAP_TEXEL - 1e-3) + 1)
  return {
    material,
    decal: -1,
    brush: -1,
    vertices,
    normals: smoothNormals ?? vertices.map(() => normal),
    uvs: vertices.map((_, i) => [uOffset === undefined ? s[i]! : s[i]! - minS + uOffset, t[i]!]),
    chart: material.startsWith('glow')
      ? null
      : { x: 0, y: 0, width: texels(size[0]), height: texels(size[1]) },
    origin,
    u,
    v,
    size,
  }
}

/** Shelf packing, tallest charts first. Returns the atlas height, a power of two. */
function packCharts(surfaces: Surface[]): number {
  const charts = surfaces.flatMap((s) => (s.chart ? [s.chart] : []))
  charts.sort((a, b) => b.height - a.height || b.width - a.width)
  let x = 0
  let y = 0
  let shelf = 0
  for (const chart of charts) {
    const width = chart.width + PADDING * 2
    if (x + width > LIGHTMAP_WIDTH) {
      x = 0
      y += shelf
      shelf = 0
    }
    chart.x = x + PADDING
    chart.y = y + PADDING
    x += width
    shelf = Math.max(shelf, chart.height + PADDING * 2)
  }
  return 2 ** Math.ceil(Math.log2(y + shelf))
}

interface Solid {
  min: Vec3
  max: Vec3
  planes: { normal: Vec3; offset: number }[]
}

function toSolid(brush: Brush): Solid {
  const faces = brushFaces(brush.type === 'stairs' ? { ...brush, type: 'ramp' } : brush)
  const points = faces.flatMap((f) => f.vertices)
  const extent = (pick: (p: Vec3) => number) => points.map(pick)
  return {
    min: vec3(
      Math.min(...extent((p) => p.x)),
      Math.min(...extent((p) => p.y)),
      Math.min(...extent((p) => p.z)),
    ),
    max: vec3(
      Math.max(...extent((p) => p.x)),
      Math.max(...extent((p) => p.y)),
      Math.max(...extent((p) => p.z)),
    ),
    planes: faces.map((f) => ({ normal: f.normal, offset: dot(f.normal, f.vertices[0]!) })),
  }
}

const contains = (solid: Solid, p: Vec3): boolean =>
  p.x > solid.min.x &&
  p.x < solid.max.x &&
  p.y > solid.min.y &&
  p.y < solid.max.y &&
  p.z > solid.min.z &&
  p.z < solid.max.z &&
  solid.planes.every(({ normal, offset }) => dot(normal, p) < offset)

/** A face is hidden when every sample just in front of it is buried in a solid or out of bounds. */
function isVisible(face: Face, solids: Solid[], { min, max }: Volume): boolean {
  const { vertices, normal } = face
  const [a, ...rest] = vertices as [Vec3, ...Vec3[]]
  for (let i = 0; i + 1 < rest.length; i++) {
    const ab = subtract(rest[i]!, a)
    const ac = subtract(rest[i + 1]!, a)
    const steps = Math.min(48, Math.max(3, Math.ceil(Math.max(length(ab), length(ac)))))
    for (let j = 0; j < steps; j++) {
      for (let k = 0; j + k < steps; k++) {
        const s = (j + 1 / 3) / steps
        const t = (k + 1 / 3) / steps
        const p = vec3(
          a.x + ab.x * s + ac.x * t + normal.x * 0.02,
          a.y + ab.y * s + ac.y * t + normal.y * 0.02,
          a.z + ab.z * s + ac.z * t + normal.z * 0.02,
        )
        const inside =
          p.x > min[0] && p.x < max[0] && p.y > min[1] && p.y < max[1] && p.z > min[2] && p.z < max[2]
        if (inside && !solids.some((solid) => contains(solid, p))) return true
      }
    }
  }
  return false
}
