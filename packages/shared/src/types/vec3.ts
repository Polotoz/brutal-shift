export interface Vec3 {
  x: number
  y: number
  z: number
}

export type Vec3Tuple = readonly [number, number, number]

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z })
export const fromTuple = ([x, y, z]: Vec3Tuple): Vec3 => ({ x, y, z })
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z
export const length = (v: Vec3): number => Math.hypot(v.x, v.y, v.z)
export const horizontalLength = (v: Vec3): number => Math.hypot(v.x, v.z)
export const isFiniteVec3 = (v: Vec3): boolean =>
  Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)

export const cross = (a: Vec3, b: Vec3): Vec3 =>
  vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)

export const subtract = (a: Vec3, b: Vec3): Vec3 => vec3(a.x - b.x, a.y - b.y, a.z - b.z)

export function copy(target: Vec3, source: Vec3): Vec3 {
  target.x = source.x
  target.y = source.y
  target.z = source.z
  return target
}

/** target += v * scale */
export function addScaled(target: Vec3, v: Vec3, scale: number): Vec3 {
  target.x += v.x * scale
  target.y += v.y * scale
  target.z += v.z * scale
  return target
}

export function scaleInPlace(v: Vec3, scale: number): Vec3 {
  v.x *= scale
  v.y *= scale
  v.z *= scale
  return v
}

export function normalize(v: Vec3): Vec3 {
  const size = length(v)
  return size > 0 ? scaleInPlace(v, 1 / size) : v
}
