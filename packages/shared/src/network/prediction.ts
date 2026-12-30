import type { Combat, Combatant } from '../combat/combat.ts'
import type { Fighter } from '../combat/fighter.ts'
import { WEAPON_IDS } from '../configuration/weapons.ts'
import type { PlayerState } from '../movement/state.ts'
import { runCommand, type CommandEvents } from '../simulation/command.ts'
import type { Level } from '../simulation/level.ts'
import { addScaled, length, scaleInPlace, subtract, vec3, type Vec3 } from '../types/vec3.ts'
import type { Status } from './messages.ts'
import type { Command } from './protocol.ts'

/** Differences below these come from rounding, not from a wrong prediction. Meters, m/s, seconds. */
const POSITION_TOLERANCE = 0.005
const VELOCITY_TOLERANCE = 0.02
const COOLDOWN_TOLERANCE = 1e-4
/** Corrections longer than this are shown at once, meters: the player was moved, not nudged. */
const MAX_SMOOTHED = 2
const SMOOTHING = 12
/** Three seconds. Beyond that, the connection is lost anyway. */
const MAX_PENDING = 360

type Situation = Pick<Combatant, 'player' | 'fighter' | 'projectiles'>

interface Step {
  command: Command
  after: Situation
}

const clonePlayer = (state: PlayerState): PlayerState => ({
  position: { ...state.position },
  velocity: { ...state.velocity },
  grounded: state.grounded,
  groundNormal: { ...state.groundNormal },
  jumpHeld: state.jumpHeld,
  lateJump: state.lateJump,
})

const cloneSituation = ({ player, fighter, projectiles }: Situation): Situation => ({
  player: clonePlayer(player),
  fighter: { ...fighter, owned: { ...fighter.owned }, ammo: { ...fighter.ammo } },
  // Their direction never changes.
  projectiles: projectiles.map((projectile) => ({ ...projectile, position: { ...projectile.position } })),
})

/**
 * Runs the commands of the local player at once, without waiting for the server. When the server
 * disagrees about a past command, starts again from its answer and replays every later command.
 */
export class Prediction {
  readonly self: Combatant
  /** Number of times the server disagreed about the movement. */
  corrections = 0
  /** What to add to the simulated position when showing it, so that corrections are not seen. */
  readonly offset: Vec3 = vec3()
  private readonly level: Level
  private readonly combat: Combat
  /** Starts with the last step confirmed by the server. */
  private steps: Step[]

  constructor(level: Level, combat: Combat, self: Combatant, lastCommand: Command) {
    this.level = level
    this.combat = combat
    this.self = self
    this.steps = [{ command: lastCommand, after: cloneSituation(self) }]
  }

  /** Commands the server has not answered yet. */
  get pending(): number {
    return this.steps.length - 1
  }

  predict(command: Command): CommandEvents {
    const events = runCommand(this.level, this.combat, this.self, command)
    this.steps.push({ command, after: cloneSituation(this.self) })
    if (this.steps.length > MAX_PENDING) this.steps.shift()
    return events
  }

  /** `status` is the situation on the server after the command it acknowledges. */
  reconcile({ acknowledged, player, fighter }: Status): void {
    const index = this.steps.findIndex(({ command }) => command.sequence === acknowledged)
    if (index < 0) return
    this.steps.splice(0, index)
    const [confirmed, ...later] = this.steps as [Step, ...Step[]]
    const isPlaced = samePlayer(confirmed.after.player, player)
    if (isPlaced && sameFighter(confirmed.after.fighter, fighter)) return

    const before = this.self.player.position
    // Rounded by the trip: only use what is wrong.
    if (!isPlaced) {
      this.corrections++
      confirmed.after.player = player
    }
    confirmed.after.fighter = fighter
    Object.assign(this.self, cloneSituation(confirmed.after))
    for (const step of later) {
      runCommand(this.level, this.combat, this.self, step.command)
      step.after = cloneSituation(this.self)
    }
    addScaled(this.offset, subtract(before, this.self.player.position), 1)
    if (length(this.offset) > MAX_SMOOTHED) scaleInPlace(this.offset, 0)
  }

  /** Removes projectiles the server knows to be gone, also from what may be replayed. */
  removeProjectiles(isGone: (id: number) => boolean): void {
    for (const situation of [this.self, ...this.steps.map(({ after }) => after)])
      situation.projectiles = situation.projectiles.filter(({ id }) => !isGone(id))
  }

  /** Call it on every frame. */
  smooth(dt: number): void {
    scaleInPlace(this.offset, Math.exp(-SMOOTHING * dt))
  }
}

const samePlayer = (a: PlayerState, b: PlayerState): boolean =>
  a.grounded === b.grounded &&
  length(subtract(a.position, b.position)) < POSITION_TOLERANCE &&
  length(subtract(a.velocity, b.velocity)) < VELOCITY_TOLERANCE

const sameFighter = (a: Fighter, b: Fighter): boolean =>
  a.health === b.health &&
  a.armor === b.armor &&
  a.weapon === b.weapon &&
  a.nextWeapon === b.nextWeapon &&
  Math.abs(Math.max(0, a.cooldown) - Math.max(0, b.cooldown)) < COOLDOWN_TOLERANCE &&
  WEAPON_IDS.every((id) => a.owned[id] === b.owned[id] && a.ammo[id] === b.ammo[id])
