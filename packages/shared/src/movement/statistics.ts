import { horizontalLength, type Vec3 } from '../types/vec3.ts'
import type { PlayerState } from './state.ts'

/** Numbers shown by the movement training HUD. */
export class MovementStatistics {
  maxSpeed = 0
  jumpCount = 0
  /** Horizontal distance between the last takeoff and touchdown, in meters. */
  lastJumpDistance = 0
  private takeoff: Vec3 | null = null

  record(state: PlayerState, events: { jumped: boolean }, before: Vec3): void {
    this.maxSpeed = Math.max(this.maxSpeed, horizontalLength(state.velocity))
    if (events.jumped) {
      this.jumpCount++
      this.takeoff = { ...before }
    }
    if (state.grounded && this.takeoff) {
      this.lastJumpDistance = Math.hypot(state.position.x - this.takeoff.x, state.position.z - this.takeoff.z)
      this.takeoff = null
    }
  }

  /** Forgets the current jump, e.g. after a teleport. */
  cancelJump(): void {
    this.takeoff = null
  }

  reset(): void {
    this.maxSpeed = 0
    this.jumpCount = 0
    this.lastJumpDistance = 0
    this.takeoff = null
  }
}
