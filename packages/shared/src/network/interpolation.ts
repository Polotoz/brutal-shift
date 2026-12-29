import { addScaled, length, subtract, vec3, type Vec3 } from '../types/vec3.ts'
import { NETWORK } from '../configuration/network.ts'

export interface Pose {
  position: Vec3
  velocity: Vec3
  yaw: number
  pitch: number
  grounded: boolean
}

/** Longest move between two snapshots, meters. Anything longer is a teleporter or a new life. */
const MAX_TRAVEL = 5
const HISTORY_SECONDS = 1

/** Recent positions of another player. */
export class PoseHistory {
  private poses: { time: number; pose: Pose }[] = []

  /** `time` is the server time of the snapshot, in seconds. */
  push(time: number, pose: Pose): void {
    if (this.poses.length && time <= this.poses.at(-1)!.time) return
    this.poses.push({ time, pose })
    while (this.poses[0]!.time < time - HISTORY_SECONDS) this.poses.shift()
  }

  at(time: number): Pose | null {
    const next = this.poses.findIndex((entry) => entry.time > time)
    if (next === 0) return this.poses[0]!.pose
    if (next < 0) {
      const last = this.poses.at(-1)
      if (!last) return null
      // No news yet: carry on for a moment rather than freezing at each late snapshot.
      const position = { ...last.pose.position }
      addScaled(position, last.pose.velocity, Math.min(time - last.time, NETWORK.maxExtrapolation))
      return { ...last.pose, position }
    }
    const a = this.poses[next - 1]!
    const b = this.poses[next]!
    if (length(subtract(a.pose.position, b.pose.position)) > MAX_TRAVEL) return a.pose
    const t = (time - a.time) / (b.time - a.time)
    return {
      position: mix(a.pose.position, b.pose.position, t),
      velocity: mix(a.pose.velocity, b.pose.velocity, t),
      yaw: a.pose.yaw + shortestTurn(a.pose.yaw, b.pose.yaw) * t,
      pitch: a.pose.pitch + (b.pose.pitch - a.pose.pitch) * t,
      grounded: a.pose.grounded,
    }
  }
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 =>
  vec3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)

const shortestTurn = (from: number, to: number): number =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from))

const CLOCK_SAMPLES = NETWORK.snapshotRate * 2
/** Share of a second by which the clock may be adjusted in one second: too little to be seen. */
const CLOCK_SLEW = 0.05
const CLOCK_JUMP = 0.5

/**
 * Estimates the server time at which the snapshots arriving now were sent. The least delayed of the
 * recent snapshots is the reference, so that jitter does not shake the result.
 */
export class ServerClock {
  private samples: number[] = []
  private offset: number | null = null
  private updated = 0

  receive(serverTime: number, now: number): void {
    this.samples.push(serverTime - now)
    if (this.samples.length > CLOCK_SAMPLES) this.samples.shift()
    const target = Math.max(...this.samples)
    if (this.offset === null || Math.abs(target - this.offset) > CLOCK_JUMP) this.offset = target
    const most = CLOCK_SLEW * (now - this.updated)
    this.offset += Math.max(-most, Math.min(most, target - this.offset))
    this.updated = now
  }

  /** Returns null before the first snapshot. */
  at(now: number): number | null {
    return this.offset === null ? null : now + this.offset
  }

  /** Forgets everything, after an interruption. */
  reset(): void {
    this.samples = []
    this.offset = null
  }
}
