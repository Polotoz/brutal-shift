import {
  arsenalOf,
  Combat,
  compareScores,
  createFighter,
  createPlayerState,
  decodeEffects,
  DEFAULT_MOVEMENT,
  EFFECTS_MESSAGE,
  FixedStepLoop,
  MODES,
  MovementStatistics,
  NETWORK,
  parseMutators,
  PoseHistory,
  respawnRule,
  ServerClock,
  SIMULATION,
  TICK_SECONDS,
  vec3,
  WEAPON_IDS,
  type Combatant,
  type CombatEvent,
  type Effect,
  type Impact,
  type Level,
  type MatchPhase,
  type ModeDefinition,
  type MutatorId,
  type OperatorId,
  type PlayerCommand,
  type PlayerSnapshot,
  type PlayerState,
  type Pose,
  type Projectile,
  type RespawnRule,
  type Rival,
  type RoomMessages,
  type RoomSnapshot,
  type Score,
  type Team,
  type Vec3,
  type WeaponId,
} from '@brutal-shift/shared'
import type { ArenaRoom } from './server.ts'

/** Shot of another player. */
export interface RemoteShot {
  type: 'remoteShot'
  /** Session of the shooter. */
  shooter: string
  weapon: WeaponId
  /** Eyes of the shooter. */
  origin: Vec3
  /** Where instant weapons end. */
  impacts: Impact[]
  /** What was launched otherwise. */
  projectile: Projectile | null
}

/** What happens in a room beyond the predicted combat of the local player. */
export type RoomEvent =
  | CombatEvent
  | RemoteShot
  | ({ type: 'hit' } & RoomMessages['hit'])
  | ({ type: 'kill' } & RoomMessages['kill'])
  | ({ type: 'flag' } & RoomMessages['flag'])
  | { type: 'phase'; phase: MatchPhase }

export interface ViewListener {
  onEvents(events: readonly RoomEvent[]): void
  /** False while the connection is interrupted. */
  onConnectionChanged(connected: boolean): void
  /** The room is over for this visitor, who did not ask for it. */
  onClosed(): void
}

export interface RemotePlayer {
  id: string
  name: string
  seat: number
  /** Null in modes without teams. */
  team: Team | null
  operator: OperatorId
  connected: boolean
  weapon: WeaponId
  pose: Pose
}

/** A flag as it must be shown. */
export interface FlagView {
  team: Team
  isHome: boolean
  /** Session of who carries it. */
  carrier: string | null
  position: Vec3
  /** Of the carrier, radians. */
  yaw: number
  /** Carried by the eyes in use: there is nothing to see. */
  isInHand: boolean
  /** Whether everyone may know where it is, even behind a wall: not when an opponent runs away with it. */
  isKnown: boolean
}

export interface ScoreLine extends Score {
  id: string
  name: string
  seat: number
  team: Team | null
  connected: boolean
  isBot: boolean
  ping: number
  isSelf: boolean
}

/** A room of the server, or a recording of one. */
export interface RoomSource {
  readonly roomId: string
  /** Who is looking at it. */
  readonly sessionId: string
  readonly state: RoomSnapshot
}

const IDLE: PlayerCommand = {
  forward: 0,
  right: 0,
  jump: false,
  yaw: 0,
  pitch: 0,
  fire: false,
  weapon: null,
}

/** Keeps the projectiles of others apart from those of the local player, numbered from 1. */
const shotIdOf = (seat: number, id: number): number => (seat + 1) * 2 ** 32 + id

/** What anyone can see of a room, players and spectators alike. Never decides anything. */
export abstract class RoomView<Listener extends ViewListener = ViewListener> {
  readonly code: string
  readonly statistics = new MovementStatistics()
  input: PlayerCommand = IDLE
  /** Round trip in milliseconds. */
  ping = 0
  readonly traffic = { snapshots: 0, sent: 0, received: 0 }
  readonly level: Level
  readonly mode: ModeDefinition
  readonly respawn: RespawnRule
  readonly mutators: readonly MutatorId[]
  /** Items follow the server. */
  readonly combat: Combat
  protected readonly room: RoomSource
  protected readonly listener: Listener
  protected readonly loop: FixedStepLoop
  protected readonly clock = new ServerClock()
  protected readonly histories = new Map<string, PoseHistory>()
  /** What the last frame showed of the others, which is what the player aims at. */
  protected displayed: RemotePlayer[] = []
  protected displayedAt = 0
  /** Carries the projectiles of everyone else. Being dead, it does nothing by itself. */
  protected readonly ghost: Combatant
  protected connected = true
  private phase: MatchPhase

  constructor(room: RoomSource, level: Level, listener: Listener) {
    this.room = room
    this.code = room.roomId
    this.level = level
    this.listener = listener
    this.phase = room.state.phase
    const { mode, respawnDelay } = room.state
    this.mode = MODES[mode]
    this.respawn = respawnRule({ mode, respawnDelay })
    this.mutators = mutatorsOf(room.state)
    this.combat = new Combat(level, level.config, [], arsenalOf({ mode, mutators: this.mutators }))
    this.combat.rivalsOf = (self, rewound) => this.rivalsOf(self, rewound)
    this.ghost = { id: '', player: createPlayerState(), fighter: createFighter(), projectiles: [] }
    this.ghost.fighter.health = 0
    this.loop = new FixedStepLoop(TICK_SECONDS, SIMULATION.maxCatchUpSteps, () => this.tick())
  }

  /** Whether the camera is in the head of this player. */
  protected abstract isEyes(id: string): boolean
  /** Where the camera is. */
  abstract readonly state: PlayerState
  /** Ends the visit. */
  abstract leave(): void
  protected abstract tick(): void

  /** Follows what the server tells everyone. */
  protected listen(room: ArenaRoom): void {
    room.onStateChange(() => this.receive())
    room.onMessage(EFFECTS_MESSAGE, (bytes: Uint8Array) => {
      this.traffic.received += bytes.length
      this.emit(decodeEffects(bytes).flatMap((effect) => this.interpret(effect)))
    })
    room.onMessage('kill', (kill: RoomMessages['kill']) => this.emit([{ type: 'kill', ...kill }]))
    room.onMessage('flag', (flag: RoomMessages['flag']) => this.emit([{ type: 'flag', ...flag }]))
    room.onDrop(() => this.setConnected(false))
    room.onReconnect(() => this.setConnected(true))
    room.onLeave(() => this.listener.onClosed())
  }

  protected emit(events: readonly RoomEvent[]): void {
    this.listener.onEvents(events)
  }

  protected get isFinished(): boolean {
    return this.phase === 'finished'
  }

  protected removeProjectiles(): void {
    this.ghost.projectiles = []
  }

  /** Everything flying. */
  get projectiles(): readonly Projectile[] {
    return this.ghost.projectiles
  }

  /** People, then bots. */
  get playerCounts(): readonly [number, number] {
    const { players } = this.room.state
    const bots = [...players.values()].filter(({ isBot }) => isBot).length
    return [players.size - bots, bots]
  }

  get spectators(): number {
    return this.room.state.spectators
  }

  /** `timeLeft` is in seconds, null when the phase does not end with time. */
  get match(): { phase: MatchPhase; timeLeft: number | null; winner: string } {
    const { phase, endsAt, step, winner } = this.room.state
    return { phase, timeLeft: endsAt ? Math.max(0, endsAt - step) / NETWORK.serverRate : null, winner }
  }

  /** Best first. */
  get scores(): ScoreLine[] {
    return [...this.room.state.players]
      .map(([id, player]) => {
        const { name, seat, connected, isBot, frags, deaths, assists, captures, ping } = player
        const [team, isSelf] = [this.teamOf(id), this.isSelf(id)]
        return { id, name, seat, team, connected, isBot, frags, deaths, assists, captures, ping, isSelf }
      })
      .sort((a, b) => compareScores(a, b) || a.seat - b.seat)
  }

  /** In the order of TEAMS, empty in modes without flags. Uses the last result of `others`. */
  get flags(): FlagView[] {
    return [...this.room.state.flags].map(({ isHome, carrier: seat, x, y, z }, i) => {
      const team = i === 1 ? 1 : 0
      const [carrier] = [...this.room.state.players].find(([, player]) => player.seat === seat) ?? []
      const flag = { team, isHome, carrier: carrier ?? null, isInHand: false, yaw: 0 } as const
      if (carrier === undefined) return { ...flag, position: vec3(x, y, z), isKnown: true }
      if (this.isEyes(carrier))
        return { ...flag, position: this.state.position, isInHand: true, isKnown: false }
      const pose = this.displayed.find(({ id }) => id === carrier)?.pose
      const isKnown = pose !== undefined && this.teamOf(carrier) === this.ownTeam
      return { ...flag, position: pose?.position ?? vec3(x, y, z), yaw: pose?.yaw ?? 0, isKnown }
    })
  }

  /** Points of both teams, null in modes without teams. */
  get teamScores(): readonly [number, number] | null {
    const { teamScores } = this.room.state
    return this.mode.teams ? [teamScores[0] ?? 0, teamScores[1] ?? 0] : null
  }

  teamOf(id: string): Team | null {
    const player = this.room.state.players.get(id)
    return this.mode.teams && player ? (player.team === 1 ? 1 : 0) : null
  }

  get ownTeam(): Team | null {
    return this.teamOf(this.room.sessionId)
  }

  isSelf(id: string): boolean {
    return id === this.room.sessionId
  }

  nameOf(id: string): string {
    return this.room.state.players.get(id)?.name ?? 'SOMEONE'
  }

  /** Seconds between the displayed moment and the last tick. */
  get behind(): number {
    return (1 - this.loop.alpha) * TICK_SECONDS
  }

  /** Everyone else still alive, as they were a moment ago. `now` in seconds. Call it on every frame. */
  others(now: number): readonly RemotePlayer[] {
    const time = this.timeAt(now)
    this.displayed = []
    if (time === null) return this.displayed
    this.displayedAt = time - NETWORK.interpolationDelay
    for (const [id, { name, seat, operator, connected, weapon }] of this.room.state.players) {
      const pose = this.histories.get(id)?.at(this.displayedAt)
      if (!pose) continue
      const held = WEAPON_IDS[weapon] ?? 'riveter'
      const team = this.teamOf(id)
      this.displayed.push({ id, name, seat, team, operator, connected, weapon: held, pose })
    }
    return this.displayed
  }

  /** Server time at a given moment, seconds. */
  protected timeAt(now: number): number | null {
    return this.clock.at(now)
  }

  protected receive(): void {
    const { step, players, itemsAvailable, phase } = this.room.state
    const time = step / NETWORK.serverRate
    this.traffic.snapshots++
    this.clock.receive(time, performance.now() / 1000)
    for (const [id, player] of players) {
      if (this.isSelf(id)) continue
      // Whoever comes back does not travel from the place of death.
      if (!player.alive) {
        this.histories.delete(id)
        continue
      }
      let history = this.histories.get(id)
      if (!history) this.histories.set(id, (history = new PoseHistory()))
      history.push(time, poseOf(player))
    }
    for (const id of this.histories.keys()) if (!players.has(id)) this.histories.delete(id)

    let index = 0
    for (const isAvailable of itemsAvailable) {
      const item = this.combat.items[index++]
      if (!item || (item.respawnIn === 0) === isAvailable) continue
      item.respawnIn = isAvailable ? 0 : Infinity
      if (isAvailable) this.emit([{ type: 'itemReturned', item }])
    }
    if (phase === this.phase) return
    this.phase = phase
    if (phase === 'playing') this.removeProjectiles()
    this.emit([{ type: 'phase', phase }])
  }

  /** Turns what the server announces into what must be shown. */
  protected interpret(effect: Effect): RoomEvent[] {
    const { seat, id, weapon, position } = effect
    const [shooter] = [...this.room.state.players].find(([, player]) => player.seat === seat) ?? []
    if (shooter === undefined) return []
    if (effect.type === 'explosion') {
      const shotId = shotIdOf(seat, id)
      this.ghost.projectiles = this.ghost.projectiles.filter((projectile) => projectile.id !== shotId)
      return [effect]
    }
    return [this.repeatShot(shooter, shotIdOf(seat, id), weapon, position, effect)]
  }

  /** Fires the weapon of another player again, to find out where it reaches. */
  private repeatShot(
    shooter: string,
    shotId: number,
    weapon: WeaponId,
    origin: Vec3,
    { yaw, pitch }: { yaw: number; pitch: number },
  ): RemoteShot {
    const fighter = createFighter(weapon)
    fighter.ammo[weapon] = 1
    const feet = vec3(origin.x, origin.y - DEFAULT_MOVEMENT.eyeHeight, origin.z)
    const double: Combatant = { id: shooter, player: createPlayerState(feet), fighter, projectiles: [] }
    const command = { ...IDLE, fire: true, yaw, pitch }
    const events = this.combat.act(double, command, TICK_SECONDS, shotId)
    this.ghost.projectiles.push(...double.projectiles)
    return {
      type: 'remoteShot',
      shooter,
      weapon,
      origin,
      impacts: events.flatMap((event) => (event.type === 'shot' ? event.impacts : [])),
      projectile: double.projectiles[0] ?? null,
    }
  }

  /**
   * Bodies that stop instant shots on the screen. Nobody is hurt here, and projectiles wait for the
   * server to say whom they hit.
   */
  private rivalsOf(self: Combatant, rewound: boolean): Rival[] {
    if (!rewound) return []
    // As on the server, shots go through teammates.
    const team = this.room.state.friendlyFire ? null : this.teamOf(self.id)
    return this.bodies().filter(
      ({ combatant: { id } }) => id !== self.id && (team === null || this.teamOf(id) !== team),
    )
  }

  /** Everyone on the screen. */
  protected bodies(): Rival[] {
    return this.displayed.map(({ id, pose }) => bodyOf(id, pose.position))
  }

  protected setConnected(connected: boolean): void {
    this.connected = connected
    this.clock.reset()
    this.listener.onConnectionChanged(connected)
  }
}

export const bodyOf = (id: string, feet: Vec3): Rival => ({
  combatant: { id, player: createPlayerState(), fighter: createFighter(), projectiles: [] },
  feet,
})

export const mutatorsOf = ({ mutators }: RoomSnapshot): readonly MutatorId[] =>
  parseMutators([...mutators]) ?? []

const poseOf = (player: PlayerSnapshot): Pose => ({
  position: vec3(player.x, player.y, player.z),
  velocity: vec3(player.velocityX, player.velocityY, player.velocityZ),
  yaw: player.yaw,
  pitch: player.pitch,
  grounded: player.grounded,
})
