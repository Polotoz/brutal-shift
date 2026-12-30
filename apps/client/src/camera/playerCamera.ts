import { horizontalLength, type Vec3 } from '@brutal-shift/shared'
import type { PerspectiveCamera } from 'three'

export interface CameraEffects {
  viewBob: boolean
  landingDip: boolean
  strafeRoll: boolean
  deathFall: boolean
}

const STEP_SMOOTHING = 16
/** Of the spring that absorbs landings: the lowest point comes after a twentieth of a second. */
const LANDING_SPRING = 19
const MAX_LANDING_DIP = 0.16
/** Height of the eyes of a dead player, meters. */
const FALLEN_HEIGHT = 0.35
const FALLEN_ROLL = (28 * Math.PI) / 180
const FALL_SECONDS = 0.45
const MAX_ROLL = (1.2 * Math.PI) / 180

/** First-person view. Orientation is never smoothed; only cosmetic offsets are. */
export class PlayerCamera {
  effects: CameraEffects = { viewBob: false, landingDip: true, strafeRoll: false, deathFall: true }
  private stepDebt = 0
  private dip = 0
  private dipSpeed = 0
  private bobPhase = 0
  private bobWeight = 0
  private roll = 0
  /** 0 standing, 1 lying on the floor. */
  private fallen = 0

  /** Hides an instant vertical displacement, paid back over the next frames. */
  absorbStep(offset: number): void {
    this.stepDebt = Math.max(-0.5, Math.min(0.5, this.stepDebt + offset))
  }

  land(speed: number): void {
    if (!this.effects.landingDip || speed <= 4) return
    const depth = Math.min(MAX_LANDING_DIP, (speed - 4) * 0.012)
    this.dipSpeed = Math.max(this.dipSpeed, depth * LANDING_SPRING * Math.E)
  }

  reset(): void {
    this.stepDebt = 0
    this.dip = 0
    this.dipSpeed = 0
    this.roll = 0
    this.fallen = 0
  }

  update(
    camera: PerspectiveCamera,
    feet: Vec3,
    velocity: Vec3,
    grounded: boolean,
    eyeHeight: number,
    yaw: number,
    pitch: number,
    dead: boolean,
    dt: number,
  ): void {
    this.stepDebt *= Math.exp(-STEP_SMOOTHING * dt)
    // Critically damped, and exact at any frame rate.
    const momentum = this.dipSpeed + LANDING_SPRING * this.dip
    const fade = Math.exp(-LANDING_SPRING * dt)
    this.dip = (this.dip + momentum * dt) * fade
    this.dipSpeed = (this.dipSpeed - LANDING_SPRING * momentum * dt) * fade

    const speed = horizontalLength(velocity)
    const bobbing = this.effects.viewBob && grounded ? Math.min(1, speed / 8.5) : 0
    this.bobWeight += (bobbing - this.bobWeight) * Math.min(1, dt * 10)
    this.bobPhase += speed * dt * 1.35
    const bob = Math.sin(this.bobPhase) * 0.022 * this.bobWeight

    const sideways = velocity.x * Math.cos(yaw) - velocity.z * Math.sin(yaw)
    const targetRoll = this.effects.strafeRoll ? -Math.max(-1, Math.min(1, sideways / 10)) * MAX_ROLL : 0
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 10)

    if (dead && this.effects.deathFall) this.fallen = Math.min(1, this.fallen + dt / FALL_SECONDS)
    const fall = this.fallen ** 2
    const height = eyeHeight - this.stepDebt - this.dip + bob
    camera.position.set(feet.x, feet.y + height + (FALLEN_HEIGHT - height) * fall, feet.z)
    camera.rotation.set(pitch, yaw, this.roll + FALLEN_ROLL * fall)
  }
}
