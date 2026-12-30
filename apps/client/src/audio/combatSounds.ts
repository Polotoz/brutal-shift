import {
  horizontalLength,
  ITEMS,
  targetPosition,
  TICK_SECONDS,
  fromTuple,
  type Combat,
  type CombatEvent,
  type PlayerState,
  type Projectile,
  type TickEvents,
  type Vec3,
  type WeaponId,
} from '@brutal-shift/shared'
import type { AnnouncerSound } from '../core/announcer.ts'
import type { RemotePlayer, RemoteShot } from '../networking/roomView.ts'
import type { AudioEngine, Voice } from './audioEngine.ts'
import type { LoopId } from './loops.ts'

/** Meters between two footsteps. */
const STRIDE = 2.6
/** Slower than this, steps are silent. */
const QUIET_SPEED = 4

/** Of each shot. The ARC-9 is a continuous sound instead. */
const SHOT_VOLUMES: Record<Exclude<WeaponId, 'arc9'>, number> = {
  riveter: 0.5,
  demolisher: 0.8,
  lancer: 0.8,
  breacher: 0.9,
  foundry: 0.45,
}
/** Seconds the ARC-9 keeps sounding after its last discharge. */
const ARC_HOLD = 0.07
const FLIGHTS: Partial<Record<WeaponId, { loop: LoopId; volume: number }>> = {
  demolisher: { loop: 'chargeFlight', volume: 1 },
  foundry: { loop: 'moltenFlight', volume: 0.5 },
}
const MAX_FLIGHTS = 8
/** Shortest time between two hit confirmations, seconds. */
const HIT_SPACING = 0.06

/** What was last heard of another player. */
interface Steps {
  walked: number
  grounded: boolean
}

/** Chooses which sound each simulation event makes. */
export class CombatSounds {
  private readonly audio: AudioEngine
  private walked = 0
  private arc: Voice | null = null
  private arcLeft = 0
  private hitQuiet = 0
  private readonly steps = new Map<string, Steps>()
  private readonly remoteArcs = new Map<string, { voice: Voice; left: number }>()
  private readonly flights = new Map<number, Voice>()

  constructor(audio: AudioEngine) {
    this.audio = audio
  }

  /** Called on every tick. */
  move(events: TickEvents, { velocity, grounded }: PlayerState): void {
    if (events.jumped) this.audio.play('jump', { volume: 0.35, variation: 0.06 })
    if (events.landingSpeed > 3) {
      this.audio.play('land', { volume: Math.min(0.8, events.landingSpeed * 0.05), variation: 0.06 })
    }
    if (events.jumpPad) this.audio.play('jumpPad', { volume: 0.8 })
    if (events.teleport) this.audio.play('teleport', { volume: 0.8 })

    const speed = horizontalLength(velocity)
    if (!grounded || speed < QUIET_SPEED) return
    this.walked += speed * TICK_SECONDS
    if (this.walked < STRIDE) return
    this.walked %= STRIDE
    this.audio.play('step', { volume: 0.22, variation: 0.12 })
  }

  /** Called on every frame: follows the continuous sounds. */
  update(dt: number, projectiles: readonly Projectile[]): void {
    this.hitQuiet -= dt
    this.arcLeft -= dt
    if (this.arcLeft <= 0) {
      this.arc?.stop()
      this.arc = null
    }
    for (const [shooter, arc] of this.remoteArcs) {
      arc.left -= dt
      if (arc.left > 0) continue
      arc.voice.stop()
      this.remoteArcs.delete(shooter)
    }
    for (const { id, weapon, position } of projectiles) {
      const voice = this.flights.get(id)
      const flight = FLIGHTS[weapon]
      if (voice) voice.move(position)
      else if (flight && this.flights.size < MAX_FLIGHTS) {
        const started = this.audio.loop(flight.loop, { at: position, volume: flight.volume })
        if (started) this.flights.set(id, started)
      }
    }
    for (const [id, voice] of this.flights) {
      if (projectiles.some((projectile) => projectile.id === id)) continue
      voice.stop()
      this.flights.delete(id)
    }
  }

  /** Footsteps and jumps of the others, call it on every frame. */
  others(dt: number, players: readonly RemotePlayer[]): void {
    for (const { id, pose } of players) {
      const { position: at, velocity, grounded } = pose
      const steps = this.steps.get(id) ?? { walked: 0, grounded }
      this.steps.set(id, steps)
      if (steps.grounded && !grounded && velocity.y > 3) {
        this.audio.play('jump', { at, volume: 0.6, variation: 0.06 })
      } else if (!steps.grounded && grounded) this.audio.play('land', { at, volume: 0.6, variation: 0.06 })
      steps.grounded = grounded
      const speed = horizontalLength(velocity)
      if (!grounded || speed < QUIET_SPEED) continue
      steps.walked += speed * dt
      if (steps.walked < STRIDE) continue
      steps.walked %= STRIDE
      this.audio.play('step', { at, volume: 0.6, variation: 0.12 })
    }
    if (this.steps.size === players.length) return
    for (const id of this.steps.keys()) if (!players.some((p) => p.id === id)) this.steps.delete(id)
  }

  remoteShot({ shooter, weapon, impacts }: RemoteShot, at: Vec3): void {
    const { audio } = this
    if (weapon !== 'arc9') {
      audio.play(weapon, { at, volume: SHOT_VOLUMES[weapon] * 1.4, variation: 0.04 })
      const wall = impacts.find(({ normal }) => normal)
      if (wall) audio.play('ricochet', { at: wall.end, volume: 0.6, variation: 0.15 })
      return
    }
    const arc = this.remoteArcs.get(shooter)
    if (arc) {
      arc.left = ARC_HOLD
      arc.voice.move(at)
      return
    }
    audio.play('arcStart', { at, volume: 1, variation: 0.1 })
    const voice = audio.loop('arc', { at, volume: 0.8 })
    if (voice) this.remoteArcs.set(shooter, { voice, left: ARC_HOLD })
  }

  /** Confirmation for whoever hit someone. */
  hit(): void {
    if (this.hitQuiet > 0) return
    this.audio.play('hit', { volume: 0.55 })
    this.hitQuiet = HIT_SPACING
  }

  destroyed(at: Vec3): void {
    this.audio.play('destroyed', { at, volume: 1.4 })
  }

  /** Everyone hears about the flags, wherever they are. */
  flag(isGood: boolean): void {
    this.audio.play(isGood ? 'flagGood' : 'flagBad', { volume: 0.7 })
  }

  announce(sound: AnnouncerSound): void {
    this.audio.play(sound, { volume: 0.7, bus: 'announcer' })
  }

  death(): void {
    this.audio.play('death')
  }

  combat(event: CombatEvent, combat: Combat): void {
    const { audio } = this
    switch (event.type) {
      case 'fired':
        if (event.weapon === 'arc9') {
          if (!this.arc) audio.play('arcStart', { volume: 0.7, variation: 0.1 })
          this.arc ??= audio.loop('arc', { volume: 0.55 })
          this.arcLeft = ARC_HOLD
        } else audio.play(event.weapon, { volume: SHOT_VOLUMES[event.weapon], variation: 0.04 })
        break
      case 'dry':
        audio.play('dry')
        break
      case 'switched':
        audio.play('switch', { volume: 0.7 })
        break
      case 'shot': {
        const wall = event.weapon !== 'arc9' && event.impacts.find(({ normal }) => normal)
        if (wall) audio.play('ricochet', { at: wall.end, volume: 0.6, variation: 0.15 })
        break
      }
      case 'explosion':
        if (event.weapon === 'foundry')
          audio.play('splash', { at: event.position, volume: 0.8, variation: 0.12 })
        else audio.play('explosion', { at: event.position, volume: 1.5, variation: 0.08 })
        break
      case 'targetHit':
        this.hit()
        if (event.destroyed) this.destroyed(targetPosition(event.target.definition, combat.time))
        break
      case 'targetReturned':
        audio.play('returned', { at: targetPosition(event.target.definition, combat.time), volume: 0.4 })
        break
      case 'itemReturned':
        audio.play('returned', { at: fromTuple(event.item.spawn.position), volume: 0.7 })
        break
      case 'collected': {
        const { type } = ITEMS[event.item.spawn.item]
        audio.play(type, { volume: 0.8 })
        break
      }
      case 'hurt':
        audio.play('hurt', { volume: 0.8, variation: 0.05 })
        break
    }
  }
}
