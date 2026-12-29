import { cross, fromTuple, normalize, subtract, vec3, type Vec3 } from '../types/vec3.ts'
import type { AscentDirection, Brush, MaterialId } from './types.ts'

/** Planar convex polygon, counter-clockwise when seen from the side its normal points to. */
export interface Face {
  vertices: Vec3[]
  normal: Vec3
  /** Per-vertex normals, only for smooth surfaces such as cylinder sides. */
  smoothNormals?: Vec3[]
  /** Arc-length texture offset, only for cylinder sides. */
  uOffset?: number
  material: MaterialId
}

function face(vertices: Vec3[], material: MaterialId, outwardFrom: Vec3): Face {
  const normal = normalize(cross(subtract(vertices[1]!, vertices[0]!), subtract(vertices[2]!, vertices[0]!)))
  const reference = subtract(vertices[0]!, outwardFrom)
  if (normal.x * reference.x + normal.y * reference.y + normal.z * reference.z < 0) {
    vertices.reverse()
    normal.x *= -1
    normal.y *= -1
    normal.z *= -1
  }
  return { vertices, normal, material }
}

function centroid(points: readonly Vec3[]): Vec3 {
  const sum = vec3()
  for (const p of points) {
    sum.x += p.x / points.length
    sum.y += p.y / points.length
    sum.z += p.z / points.length
  }
  return sum
}

function hullFromRings(bottom: Vec3[], top: Vec3[], material: MaterialId): Face[] {
  const center = centroid([...bottom, ...top])
  const faces = [face([...bottom], material, center), face([...top], material, center)]
  bottom.forEach((a, i) => {
    const j = (i + 1) % bottom.length
    faces.push(face([a, bottom[j]!, top[j]!, top[i]!], material, center))
  })
  return faces
}

const boxCorners = (min: Vec3, max: Vec3, y: number): Vec3[] => [
  vec3(min.x, y, min.z),
  vec3(max.x, y, min.z),
  vec3(max.x, y, max.z),
  vec3(min.x, y, max.z),
]

/** The six corners of a wedge rising toward `up`. */
function rampCorners(min: Vec3, max: Vec3, up: AscentDirection): { base: Vec3[]; ridge: Vec3[] } {
  const base = boxCorners(min, max, min.y)
  const ridge = boxCorners(min, max, max.y).filter((c) =>
    up === '+x' ? c.x === max.x : up === '-x' ? c.x === min.x : up === '+z' ? c.z === max.z : c.z === min.z,
  )
  return { base, ridge }
}

function rampFaces(min: Vec3, max: Vec3, up: AscentDirection, material: MaterialId): Face[] {
  const { base, ridge } = rampCorners(min, max, up)
  const center = centroid([...base, ...ridge])
  const [r0, r1] = ridge as [Vec3, Vec3]
  const under = (r: Vec3) => base.find((b) => b.x === r.x && b.z === r.z)!
  const b0 = under(r0)
  const b1 = under(r1)
  const low = base.filter((b) => b !== b0 && b !== b1)
  // The low corner facing r0 shares its coordinate across the ascent axis.
  const across = up.endsWith('x') ? 'z' : 'x'
  const l0 = low.find((l) => l[across] === r0[across])!
  const l1 = low.find((l) => l !== l0)!
  return [
    face([...base], material, center),
    face([l0, l1, r1, r0], material, center),
    face([b0, b1, r1, r0], material, center),
    face([l0, b0, r0], material, center),
    face([l1, b1, r1], material, center),
  ]
}

function stairFaces(min: Vec3, max: Vec3, up: AscentDirection, steps: number, material: MaterialId): Face[] {
  const faces: Face[] = []
  const axis = up.endsWith('x') ? 'x' : 'z'
  const sign = up.startsWith('+') ? 1 : -1
  const run = (max[axis] - min[axis]) / steps
  const rise = (max.y - min.y) / steps
  for (let i = 0; i < steps; i++) {
    const stepMin = { ...min }
    const stepMax = { ...max, y: min.y + rise * (i + 1) }
    // Each step is a full-height block reaching the back of the staircase start of the next one.
    if (sign > 0) {
      stepMin[axis] = min[axis] + run * i
      stepMax[axis] = min[axis] + run * (i + 1)
    } else {
      stepMax[axis] = max[axis] - run * i
      stepMin[axis] = max[axis] - run * (i + 1)
    }
    const block = hullFromRings(
      boxCorners(stepMin, stepMax, stepMin.y),
      boxCorners(stepMin, stepMax, stepMax.y),
      material,
    )
    // The riser only shows its top part; the back is covered by the next step except on the last one.
    for (const f of block) {
      const facing = f.normal[axis] * sign
      if (facing > 0.5 && i < steps - 1) continue
      if (facing < -0.5) {
        f.vertices = f.vertices.map((v) => ({ ...v, y: Math.max(v.y, min.y + rise * i) }))
      }
      faces.push(f)
    }
  }
  return faces
}

/** 0.1 mm steps: see quantize() in builder.ts. */
const round = (value: number): number => Math.round(value * 1e4) / 1e4

function cylinderRings(from: Vec3, to: Vec3, radius: number, segments: number) {
  const axis = normalize(subtract(to, from))
  const helper = Math.abs(axis.y) > 0.9 ? vec3(1, 0, 0) : vec3(0, 1, 0)
  const u = normalize(cross(helper, axis))
  const v = cross(axis, u)
  const radial = Array.from({ length: segments }, (_, i) => {
    const angle = ((i + 0.5) / segments) * Math.PI * 2
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    return vec3(u.x * c + v.x * s, u.y * c + v.y * s, u.z * c + v.z * s)
  })
  const ring = (o: Vec3) =>
    radial.map((r) => vec3(round(o.x + r.x * radius), round(o.y + r.y * radius), round(o.z + r.z * radius)))
  return { radial, bottom: ring(from), top: ring(to) }
}

/** Faces to render for a brush. */
export function brushFaces(brush: Brush): Face[] {
  switch (brush.type) {
    case 'box': {
      const min = fromTuple(brush.min)
      const max = fromTuple(brush.max)
      return hullFromRings(boxCorners(min, max, min.y), boxCorners(min, max, max.y), brush.material)
    }
    case 'ramp':
      return rampFaces(fromTuple(brush.min), fromTuple(brush.max), brush.up, brush.material)
    case 'stairs':
      return stairFaces(fromTuple(brush.min), fromTuple(brush.max), brush.up, brush.steps, brush.material)
    case 'prism':
      return hullFromRings(
        brush.points.map(([x, z]) => vec3(x, brush.y0, z)),
        brush.points.map(([x, z]) => vec3(x, brush.y1, z)),
        brush.material,
      )
    case 'cylinder': {
      const { radial, bottom, top } = cylinderRings(
        fromTuple(brush.from),
        fromTuple(brush.to),
        brush.radius,
        brush.segments,
      )
      const faces = hullFromRings(bottom, top, brush.material)
      if (brush.segments < 9) return faces
      const arc = (2 * Math.PI * brush.radius) / brush.segments
      faces.slice(2).forEach((f, i) => {
        const normalOf = new Map<Vec3, Vec3>([
          [bottom[i]!, radial[i]!],
          [top[i]!, radial[i]!],
          [bottom[(i + 1) % brush.segments]!, radial[(i + 1) % brush.segments]!],
          [top[(i + 1) % brush.segments]!, radial[(i + 1) % brush.segments]!],
        ])
        f.smoothNormals = f.vertices.map((v) => normalOf.get(v)!)
        f.uOffset = arc * i
      })
      return faces
    }
  }
}

/** Points whose convex hull is the collision shape of a brush. */
export function brushHull(brush: Brush): Vec3[] {
  switch (brush.type) {
    case 'box': {
      const min = fromTuple(brush.min)
      const max = fromTuple(brush.max)
      return [...boxCorners(min, max, min.y), ...boxCorners(min, max, max.y)]
    }
    case 'ramp':
    case 'stairs': {
      const { base, ridge } = rampCorners(fromTuple(brush.min), fromTuple(brush.max), brush.up)
      return [...base, ...ridge]
    }
    case 'prism':
      return [brush.y0, brush.y1].flatMap((y) => brush.points.map(([x, z]) => vec3(x, y, z)))
    case 'cylinder': {
      const { bottom, top } = cylinderRings(
        fromTuple(brush.from),
        fromTuple(brush.to),
        brush.radius,
        brush.segments,
      )
      return [...bottom, ...top]
    }
  }
}

/** Closed convex polyhedron used for collision. */
export const collisionFaces = (brush: Brush): Face[] =>
  brushFaces(brush.type === 'stairs' ? { ...brush, type: 'ramp' } : brush)
