import { vec3, type Vec3 } from '../types/vec3.ts'

/** Everything the simulation needs from a player for one tick. */
export interface PlayerInput {
  /** -1 (backward) to 1 (forward). */
  forward: number
  /** -1 (left) to 1 (right). */
  right: number
  jump: boolean
  /** Radians. 0 faces -Z, positive turns left. */
  yaw: number
}

export interface PlayerState {
  /** Feet position. */
  position: Vec3
  velocity: Vec3
  grounded: boolean
  groundNormal: Vec3
  /** True until the jump key is released, for manual jumping. */
  jumpHeld: boolean
  /** Ticks left to jump although the ground is no longer there, after walking off a ledge. */
  lateJump: number
}

export interface MoveEvents {
  jumped: boolean
  /** Downward speed at touchdown, 0 when the player did not land this tick. */
  landingSpeed: number
  /** Instant vertical displacement from steps and ground snapping, for camera smoothing. */
  stepOffset: number
}

export const createPlayerState = (position: Vec3 = vec3()): PlayerState => ({
  position: { ...position },
  velocity: vec3(),
  grounded: false,
  groundNormal: vec3(0, 1, 0),
  jumpHeld: false,
  lateJump: 0,
})
