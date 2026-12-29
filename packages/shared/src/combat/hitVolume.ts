import { dot, subtract, vec3, type Vec3 } from '../types/vec3.ts'

/** Vertical capsule standing on `feet`: players and training targets. */
export interface Body {
  feet: Vec3
  height: number
  radius: number
}

/** Distance along a unit direction to the body, 0 from inside, or null when missed. */
export function castRayOnBody(origin: Vec3, direction: Vec3, { feet, height, radius }: Body): number | null {
  if (distanceToBody(origin, { feet, height, radius }) <= 0) return 0
  const low = feet.y + radius
  const high = feet.y + height - radius
  const candidates: number[] = []

  const x = origin.x - feet.x
  const z = origin.z - feet.z
  const flat = direction.x ** 2 + direction.z ** 2
  if (flat > 1e-12) {
    const side = firstRoot(flat, x * direction.x + z * direction.z, x * x + z * z - radius * radius)
    const y = origin.y + direction.y * side
    if (y >= low && y <= high) candidates.push(side)
  }
  for (const y of [low, high]) {
    const offset = subtract(origin, vec3(feet.x, y, feet.z))
    candidates.push(firstRoot(1, dot(offset, direction), dot(offset, offset) - radius * radius))
  }
  const nearest = Math.min(...candidates.filter((t) => t >= 0))
  return nearest === Infinity ? null : nearest
}

/** Distance from a point to the surface of the body, negative inside. */
export function distanceToBody(point: Vec3, { feet, height, radius }: Body): number {
  const y = Math.max(feet.y + radius, Math.min(feet.y + height - radius, point.y))
  return Math.hypot(point.x - feet.x, point.y - y, point.z - feet.z) - radius
}

/** Smaller root of a·t² + 2b·t + c, NaN without any. */
const firstRoot = (a: number, b: number, c: number): number => (-b - Math.sqrt(b * b - a * c)) / a
