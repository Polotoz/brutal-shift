import {
  addScaled,
  Combat,
  CombatStatistics,
  createFighter,
  createPlayerState,
  degreesToRadians,
  FixedStepLoop,
  isFiniteVec3,
  Level,
  MODES,
  MovementStatistics,
  Revival,
  SIMULATION,
  TICK_SECONDS,
  vec3,
  viewDirection,
  type CombatEvent,
  type Fighter,
  type MapDefinition,
  type MovementConfig,
  type PlayerCommand,
  type PlayerState,
  type Projectile,
  type TickEvents,
  type Vec3,
  type WeaponId,
} from '@brutal-shift/shared'

export type DeathCause = WeaponId | 'pit' | 'command'

export interface SessionListener {
  onTick(events: TickEvents, combat: readonly CombatEvent[]): void
  onDeath(cause: DeathCause): void
  /** The player was moved discontinuously and must now look toward `yaw` (radians). */
  onRelocated(yaw: number): void
  onSpawn(): void
}

/** Speed of the noclip command, m/s. */
const FLIGHT_SPEED = 16

/** Solo training: runs the shared simulation at a fixed rate and exposes interpolated positions. */
export class TrainingSession {
  readonly level: Level
  readonly combat: Combat
  readonly statistics = new MovementStatistics()
  readonly combatStatistics = new CombatStatistics()
  state: PlayerState = createPlayerState()
  fighter: Fighter = createFighter()
  input: PlayerCommand = { forward: 0, right: 0, jump: false, yaw: 0, pitch: 0, fire: false, weapon: null }
  /** Developer option: fly through walls. */
  noclip = false
  /** Null while alive. */
  revival: Revival | null = null
  private readonly previous: Vec3 = vec3()
  private readonly loop: FixedStepLoop
  private readonly listener: SessionListener
  private spawnIndex = 0

  constructor(map: MapDefinition, config: MovementConfig, listener: SessionListener) {
    this.level = new Level(map, config)
    this.combat = new Combat(this.level, config)
    this.listener = listener
    this.loop = new FixedStepLoop(TICK_SECONDS, SIMULATION.maxCatchUpSteps, () => this.tick())
  }

  start(): void {
    this.spawnIndex = 0
    this.noclip = false
    this.statistics.reset()
    this.combatStatistics.reset()
    this.combat.reset()
    this.spawn()
  }

  /** Moves to the next spawn point, so that repeated respawns tour the map. */
  respawn(): void {
    this.spawnIndex = (this.spawnIndex + 1) % this.level.map.spawns.length
    this.spawn()
  }

  teleport(position: Vec3): void {
    this.state = createPlayerState(position)
    this.loop.reset()
    this.relocate(this.input.yaw)
  }

  die(cause: DeathCause): void {
    if (this.revival) return
    this.fighter.health = 0
    this.revival = new Revival(MODES.ffa.respawn)
    this.combatStatistics.deaths++
    this.listener.onDeath(cause)
  }

  /** Returns the number of ticks simulated: with none, `input` has had no effect yet. */
  advance(frameSeconds: number, input: PlayerCommand): number {
    this.input = input
    return this.loop.advance(frameSeconds)
  }

  /** Seconds since death, null while alive. */
  get deadFor(): number | null {
    return this.revival?.deadFor ?? null
  }

  get projectiles(): readonly Projectile[] {
    return this.combat.projectiles
  }

  /** Seconds between the displayed moment and the last tick. */
  get behind(): number {
    return (1 - this.loop.alpha) * TICK_SECONDS
  }

  /** Feet position between the last two ticks. */
  interpolatedPosition(): Vec3 {
    const { position } = this.state
    const { alpha } = this.loop
    const { previous } = this
    return vec3(
      previous.x + (position.x - previous.x) * alpha,
      previous.y + (position.y - previous.y) * alpha,
      previous.z + (position.z - previous.z) * alpha,
    )
  }

  private spawn(): void {
    const point = this.level.map.spawns[this.spawnIndex]!
    this.state = this.level.spawn(point)
    this.fighter = createFighter()
    this.revival = null
    this.loop.reset()
    this.relocate(degreesToRadians(point.yaw))
    this.listener.onSpawn()
  }

  private relocate(yaw: number): void {
    Object.assign(this.previous, this.state.position)
    this.statistics.cancelJump()
    this.input = { ...this.input, yaw, pitch: 0 }
    this.listener.onRelocated(yaw)
  }

  private tick(): void {
    Object.assign(this.previous, this.state.position)
    if (this.revival?.tick(this.input, TICK_SECONDS)) {
      this.spawn()
      return
    }
    // The dead still fall and slide, but no longer steer.
    const command = !this.revival ? this.input : { ...this.input, forward: 0, right: 0, jump: false }
    const events = this.noclip ? this.fly(command) : this.level.tick(this.state, command, TICK_SECONDS)
    if (events.died && !isFiniteVec3(this.state.position)) {
      this.spawn()
      return
    }
    this.statistics.record(this.state, events, this.previous)
    if (events.teleport) this.relocate(events.teleport.yaw)
    const combat = this.combat.tick(this.state, this.fighter, command, TICK_SECONDS)
    this.combatStatistics.record(combat, TICK_SECONDS)
    this.listener.onTick(events, combat)
    if (events.died) this.die('pit')
    for (const event of combat) if (event.type === 'killed') this.die(event.weapon)
  }

  private fly({ forward, right, jump, yaw, pitch }: PlayerCommand): TickEvents {
    const velocity = addScaled(vec3(), viewDirection(yaw, pitch), forward * FLIGHT_SPEED)
    addScaled(velocity, vec3(Math.cos(yaw), 0, -Math.sin(yaw)), right * FLIGHT_SPEED)
    if (jump) velocity.y += FLIGHT_SPEED
    addScaled(this.state.position, velocity, TICK_SECONDS)
    Object.assign(this.state, { velocity, grounded: false })
    return {
      jumped: false,
      landingSpeed: 0,
      stepOffset: 0,
      jumpPad: null,
      teleport: null,
      died: false,
    }
  }
}
