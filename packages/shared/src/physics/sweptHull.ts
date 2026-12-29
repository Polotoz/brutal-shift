import type { Face } from '../maps/geometry.ts'
import { addScaled, cross, dot, length, subtract, vec3, type Vec3 } from '../types/vec3.ts'

/*
 * Exact sweep of a vertical capsule against a convex polyhedron.
 *
 * Extruding the polyhedron downward by the capsule segment length reduces the capsule to its lower
 * sphere, and the sweep to a ray against a rounded polyhedron: offset faces plus edge capsules.
 * Double precision and closed form, so normals are exact (Rapier shape casts tilt them by several
 * degrees on large shapes, see docs/DECISIONS.md).
 */

export interface SweepHit {
  distance: number
  normal: Vec3
  /** Closest point on the extruded hull; its height is only meaningful on up-facing contacts. */
  point: Vec3
  /** The contact is on an edge or vertex, so `normal` belongs to no actual face. */
  corner: boolean
}

interface HullFace {
  normal: Vec3
  offset: number
  vertices: Vec3[]
}

const EPSILON = 1e-9
/** Rounding slack: resting contacts are computed distances and land on either side of the radius. */
const CONTACT_SLACK = 1e-7
/**
 * Sine of the angle under which a direction runs along a touched surface instead of into it. The
 * joints between aligned brushes have normals tilted by about 1e-6, which would stop a player there.
 */
const GRAZING = 1e-5

export class SweptHull {
  readonly min = vec3(Infinity, Infinity, Infinity)
  readonly max = vec3(-Infinity, -Infinity, -Infinity)
  private readonly faces: HullFace[]
  private readonly edges: [Vec3, Vec3][] = []

  /** `faces` must form a closed convex polyhedron. */
  constructor(faces: readonly Face[], extrusion: number) {
    this.faces = extrudeDown(faces, extrusion).map(({ normal, vertices }) => ({
      normal,
      vertices,
      offset: dot(normal, vertices[0]!),
    }))
    const seen = new Set<string>()
    const key = (v: Vec3) => `${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)}`
    for (const { vertices } of this.faces) {
      vertices.forEach((a, i) => {
        const b = vertices[(i + 1) % vertices.length]!
        const id = [key(a), key(b)].sort().join('|')
        if (!seen.has(id)) {
          seen.add(id)
          this.edges.push([a, b])
        }
        this.min.x = Math.min(this.min.x, a.x)
        this.min.y = Math.min(this.min.y, a.y)
        this.min.z = Math.min(this.min.z, a.z)
        this.max.x = Math.max(this.max.x, a.x)
        this.max.y = Math.max(this.max.y, a.y)
        this.max.z = Math.max(this.max.z, a.z)
      })
    }
  }

  /** Signed distance from a point to the hull (negative inside), with the outward normal. */
  closest(origin: Vec3): SweepHit {
    let deepest = -Infinity
    let deepestFace = this.faces[0]!
    for (const face of this.faces) {
      const distance = dot(face.normal, origin) - face.offset
      if (distance > deepest) {
        deepest = distance
        deepestFace = face
      }
    }
    const onPlane = addScaled({ ...origin }, deepestFace.normal, -deepest)
    if (deepest <= 0 || isInside(onPlane, deepestFace)) {
      return { distance: deepest, normal: deepestFace.normal, point: onPlane, corner: false }
    }
    let best = Infinity
    let point = onPlane
    for (const [a, b] of this.edges) {
      const candidate = closestOnSegment(origin, a, b)
      const distance = length(subtract(origin, candidate))
      if (distance < best) {
        best = distance
        point = candidate
      }
    }
    // A projection inside a farther face can still beat every edge.
    for (const face of this.faces) {
      const distance = dot(face.normal, origin) - face.offset
      if (distance <= 0 || distance >= best) continue
      const projected = addScaled({ ...origin }, face.normal, -distance)
      if (isInside(projected, face)) return { distance, normal: face.normal, point: projected, corner: false }
    }
    const normal = subtract(origin, point)
    return { distance: best, normal: scaled(normal, 1 / best), point, corner: true }
  }

  /** First contact of a sphere swept along a unit direction, ignoring surfaces it moves away from. */
  sweep(origin: Vec3, direction: Vec3, maxDistance: number, radius: number): SweepHit | null {
    const start = this.closest(origin)
    if (start.distance <= radius + CONTACT_SLACK) {
      return dot(start.normal, direction) < -GRAZING ? { ...start, distance: 0 } : null
    }
    if (start.distance - radius > maxDistance) return null

    let best = maxDistance
    let hit: SweepHit | null = null
    for (const face of this.faces) {
      const approach = dot(face.normal, direction)
      if (approach >= -EPSILON) continue
      const distance = (radius - (dot(face.normal, origin) - face.offset)) / approach
      if (distance < 0 || distance > best) continue
      const point = addScaled(addScaled({ ...origin }, direction, distance), face.normal, -radius)
      if (!isInside(point, face)) continue
      best = distance
      hit = { distance, normal: face.normal, point, corner: false }
    }
    for (const [a, b] of this.edges) {
      const distance = rayCapsule(origin, direction, a, b, radius)
      if (distance === null || distance >= best) continue
      const center = addScaled({ ...origin }, direction, distance)
      const point = closestOnSegment(center, a, b)
      best = distance
      hit = { distance, normal: scaled(subtract(center, point), 1 / radius), point, corner: true }
    }
    return hit
  }
}

const scaled = (v: Vec3, s: number): Vec3 => vec3(v.x * s, v.y * s, v.z * s)

function isInside(point: Vec3, face: HullFace): boolean {
  const { vertices, normal } = face
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i]!
    const edge = subtract(vertices[(i + 1) % vertices.length]!, a)
    if (dot(cross(edge, subtract(point, a)), normal) < -EPSILON) return false
  }
  return true
}

function closestOnSegment(point: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = subtract(b, a)
  const t = dot(subtract(point, a), ab) / dot(ab, ab)
  return addScaled({ ...a }, ab, Math.min(1, Math.max(0, t)))
}

/** Entry distance of a ray starting outside a capsule, or null. */
function rayCapsule(origin: Vec3, direction: Vec3, a: Vec3, b: Vec3, radius: number): number | null {
  const ab = subtract(b, a)
  const ao = subtract(origin, a)
  const abab = dot(ab, ab)
  const abd = dot(ab, direction)
  const abo = dot(ab, ao)
  const qa = abab - abd * abd
  const qb = abab * dot(ao, direction) - abo * abd
  const qc = abab * dot(ao, ao) - abo * abo - radius * radius * abab
  if (qa > EPSILON) {
    const h = qb * qb - qa * qc
    if (h < 0) return null
    const t = (-qb - Math.sqrt(h)) / qa
    const along = abo + t * abd
    if (along > 0 && along < abab) return entry(t)
    return raySphere(along <= 0 ? ao : subtract(origin, b), direction, radius)
  }
  // Parallel to the edge: only the end caps can be hit first.
  return raySphere(abd > 0 ? ao : subtract(origin, b), direction, radius)
}

function raySphere(offset: Vec3, direction: Vec3, radius: number): number | null {
  const b = dot(offset, direction)
  const h = b * b - (dot(offset, offset) - radius * radius)
  if (h < 0) return null
  const t = -b - Math.sqrt(h)
  return entry(t)
}

const entry = (t: number): number | null => (t >= -CONTACT_SLACK ? Math.max(0, t) : null)

type PlainFace = Pick<Face, 'normal' | 'vertices'>

function extrudeDown(faces: readonly Face[], depth: number): PlainFace[] {
  const lower = (v: Vec3) => vec3(v.x, v.y - depth, v.z)
  const slant = (f: PlainFace) => (Math.abs(f.normal.y) < 1e-6 ? 0 : Math.sign(f.normal.y))
  const result: PlainFace[] = faces.map((f) => {
    if (slant(f) > 0) return f
    if (slant(f) < 0) return { normal: f.normal, vertices: f.vertices.map(lower) }
    return { normal: f.normal, vertices: verticalHull([...f.vertices, ...f.vertices.map(lower)], f.normal) }
  })
  // An edge joining an upper and a lower face directly becomes a new vertical face.
  const same = (a: Vec3, b: Vec3) => length(subtract(a, b)) < 1e-5
  for (const upper of faces.filter((f) => slant(f) > 0)) {
    upper.vertices.forEach((a, i) => {
      const b = upper.vertices[(i + 1) % upper.vertices.length]!
      const joined = faces.some(
        (f) => slant(f) < 0 && f.vertices.some((v) => same(v, a)) && f.vertices.some((v) => same(v, b)),
      )
      if (!joined) return
      const normal = vec3(-(b.z - a.z), 0, b.x - a.x)
      const size = length(normal)
      const outward = dot(normal, upper.normal) >= 0 ? 1 / size : -1 / size
      const unit = scaled(normal, outward)
      result.push({ normal: unit, vertices: verticalHull([a, b, lower(a), lower(b)], unit) })
    })
  }
  return result
}

/** Convex hull of coplanar points in a vertical plane, counter-clockwise around `normal`. */
function verticalHull(points: Vec3[], normal: Vec3): Vec3[] {
  // Seen from outside with Y up, the tangent up × normal points right.
  const across = (v: Vec3) => v.x * normal.z - v.z * normal.x
  const sorted = [...points].sort((a, b) => across(a) - across(b) || a.y - b.y)
  const turn = (o: Vec3, a: Vec3, b: Vec3) =>
    (across(a) - across(o)) * (b.y - o.y) - (a.y - o.y) * (across(b) - across(o))
  const chain = (ordered: Vec3[]) => {
    const hull: Vec3[] = []
    for (const p of ordered) {
      while (hull.length >= 2 && turn(hull[hull.length - 2]!, hull[hull.length - 1]!, p) <= 1e-9) hull.pop()
      hull.push(p)
    }
    hull.pop()
    return hull
  }
  return [...chain(sorted), ...chain(sorted.reverse())]
}
