import { addScaled, dot, horizontalLength, length, scaleInPlace, vec3, type Vec3 } from '../types/vec3.ts'
import type { PlayerInput } from './state.ts'

/** Horizontal unit vector the player wants to move toward, or zero. Diagonals are normalized. */
export function wishDirection(input: PlayerInput): Vec3 {
  const forward = Math.sign(input.forward)
  const right = Math.sign(input.right)
  const size = Math.hypot(forward, right)
  if (size === 0) return vec3()
  const sin = Math.sin(input.yaw)
  const cos = Math.cos(input.yaw)
  return vec3((-sin * forward + cos * right) / size, 0, (-cos * forward - sin * right) / size)
}

export function applyFriction(velocity: Vec3, friction: number, stopSpeed: number, dt: number): void {
  const speed = length(velocity)
  if (speed < 1e-4) {
    scaleInPlace(velocity, 0)
    return
  }
  const drop = Math.max(speed, stopSpeed) * friction * dt
  scaleInPlace(velocity, Math.max(0, speed - drop) / speed)
}

/**
 * Adds speed along `direction` only up to `targetSpeed`, measured by projection. Velocity in other
 * directions is untouched, which is what makes strafe jumping possible.
 */
export function accelerate(
  velocity: Vec3,
  direction: Vec3,
  targetSpeed: number,
  acceleration: number,
  dt: number,
): void {
  const missing = targetSpeed - dot(velocity, direction)
  if (missing <= 0) return
  addScaled(velocity, direction, Math.min(missing, acceleration * targetSpeed * dt))
}

/** Rotates horizontal velocity toward `direction` without changing speed. Never helps reversing. */
export function applyAirControl(velocity: Vec3, direction: Vec3, strength: number, dt: number): void {
  const speed = horizontalLength(velocity)
  if (speed < 1e-4) return
  const alignment = (velocity.x * direction.x + velocity.z * direction.z) / speed
  if (alignment <= 0) return
  const turn = strength * alignment * alignment * dt
  const x = velocity.x + direction.x * turn
  const z = velocity.z + direction.z * turn
  const scale = speed / Math.hypot(x, z)
  velocity.x = x * scale
  velocity.z = z * scale
}

/** Removes the component of `velocity` going into the plane. */
export function clipToPlane(velocity: Vec3, normal: Vec3): void {
  const into = dot(velocity, normal)
  if (into < 0) addScaled(velocity, normal, -into)
}

/** Reorients `velocity` along the plane while keeping its magnitude. */
export function redirectAlongPlane(velocity: Vec3, normal: Vec3): void {
  const speed = length(velocity)
  addScaled(velocity, normal, -dot(velocity, normal))
  const remaining = length(velocity)
  if (remaining > 1e-6) scaleInPlace(velocity, speed / remaining)
}
