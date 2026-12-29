import {
  arsenalOf,
  Combat,
  CombatStatistics,
  compareScores,
  createScore,
  DEFAULT_MOVEMENT,
  degreesToRadians,
  isFiniteVec3,
  ladderWeapon,
  MATCH,
  MODES,
  movementOf,
  NETWORK,
  PoseHistory,
  rearm,
  respawnRule,
  Revival,
  runCommand,
  TICK_SECONDS,
  vec3,
  type Combatant,
  type CombatEvent,
  type Command,
  type Effect,
  type Level,
  type ModeDefinition,
  type Rival,
  type RoomMessages,
  type RoomRules,
  type Score,
  type SpawnPoint,
  type Status,
  type Team,
  type Vec3,
  type WeaponId,
} from '@brutal-shift/shared'
import { CommandQueue, TICKS_PER_STEP } from './commandQueue.ts'
import { Flags } from './flags.ts'
import { Match } from './match.ts'

/** Beyond this distance from everyone else, spawn points are all as good, meters. */
const SAFE_DISTANCE = 25
export const STEPS_PER_SNAPSHOT = NETWORK.serverRate / NETWORK.snapshotRate

/** One player, as only the server knows them. */
export interface ArenaPlayer {
  readonly combatant: Combatant
  readonly seat: number
  /** Played by the server. */
  readonly isBot: boolean
  /** Only means something in modes with teams. */
  team: Team
  readonly queue: CommandQueue
  /** Where the others see this player, for instant shots. */
  history: PoseHistory
  /** Someone away stays dead until the connection is back. */
  connected: boolean
  yaw: number
  pitch: number
  spawns: number
  spawnYaw: number
  /** Server time of the last spawn, seconds. */
  spawnedAt: number
  /** Null while alive. */
  revival: Revival | null
  score: Score
  /** Of the current match. */
  readonly statistics: CombatStatistics
  /** Recent damage received, by attacker. */
  readonly wounds: Map<string, { damage: number; at: number }>
}

export type OutgoingMessage = {
  [T in keyof RoomMessages]: {
    /** Session, or null for everyone. */
    to: string | null
    type: T
    content: RoomMessages[T]
  }
}[keyof RoomMessages]

/** What a step has to tell the clients. */
export interface StepResult {
  effects: Effect[]
  messages: OutgoingMessage[]
}

/** Matches of one mode in one arena. The only authority on what happens there. Knows no network library. */
export class ArenaGame {
  readonly players = new Map<string, ArenaPlayer>()
  readonly match: Match
  readonly combat: Combat
  readonly teamScores: [number, number] = [0, 0]
  /** Null in modes without flags. */
  readonly flags: Flags | null
  /** Server steps since the room was created. */
  step = 0
  readonly level: Level
  private readonly rules: RoomRules
  private readonly mode: ModeDefinition
  private effects: Effect[] = []
  private messages: OutgoingMessage[] = []
  /** Server time at which whoever acts now saw the others. */
  private seenAt = 0

  constructor(level: Level, rules: RoomRules) {
    this.level = rules.mutators.length > 0 ? level.with(movementOf(rules.mutators)) : level
    this.rules = rules
    this.mode = MODES[rules.mode]
    this.match = new Match(this.mode)
    this.flags = this.mode.flags ? new Flags(this.level) : null
    // No training targets.
    this.combat = new Combat(this.level, this.level.config, [], arsenalOf(rules))
    this.combat.rivalsOf = (self, rewound) => this.rivalsOf(self, rewound)
  }

  /** Server time, seconds. */
  get time(): number {
    return this.step / NETWORK.serverRate
  }

  join(id: string, isBot = false): ArenaPlayer {
    const taken = new Set([...this.players.values()].map(({ seat }) => seat))
    let seat = 0
    while (taken.has(seat)) seat++
    const player: ArenaPlayer = {
      combatant: {
        id,
        player: this.level.spawn(this.level.map.spawns[0]!),
        fighter: this.combat.createFighter(),
        projectiles: [],
      },
      seat,
      isBot,
      team: this.teamToJoin(),
      queue: new CommandQueue(),
      history: new PoseHistory(),
      connected: true,
      yaw: 0,
      pitch: 0,
      spawns: 0,
      spawnYaw: 0,
      spawnedAt: 0,
      revival: null,
      score: createScore(),
      statistics: new CombatStatistics(),
      wounds: new Map(),
    }
    this.players.set(id, player)
    this.spawn(player)
    return player
  }

  leave(id: string): void {
    this.players.delete(id)
    for (const { wounds } of this.players.values()) wounds.delete(id)
  }

  receive(id: string, commands: readonly Command[]): void {
    this.players.get(id)?.queue.receive(commands)
  }

  status(id: string): Status {
    const { combatant, queue, spawns, spawnYaw } = this.players.get(id)!
    const { player, fighter } = combatant
    return { acknowledged: queue.acknowledged, spawns, spawnYaw, player, fighter }
  }

  /** Runs one server step. */
  advance(): StepResult {
    this.effects = []
    this.messages = []
    this.step++
    for (const player of this.players.values()) {
      const { commands, idleTicks } = player.queue.next()
      for (const command of commands) this.run(player, command)
      const { yaw, pitch } = player
      const idle = { forward: 0, right: 0, jump: false, fire: false, weapon: null, yaw, pitch }
      for (let i = 0; i < idleTicks; i++)
        this.run(player, { ...idle, sequence: player.queue.acknowledged, seenAt: this.time })
    }
    this.combat.advance(TICKS_PER_STEP * TICK_SECONDS)
    this.moveFlags()

    if (this.mode.teams && !this.match.isLive && this.match.phase !== 'finished') this.balance()
    const wasLive = this.match.isLive
    if (this.match.advance(this.step, this.sides(), this.canPlay())) this.restart()
    if (wasLive && this.match.phase === 'finished') this.report()
    if (this.step % STEPS_PER_SNAPSHOT === 0) this.record()
    return { effects: this.effects, messages: this.messages }
  }

  private moveFlags(): void {
    if (!this.flags) return
    // Everything stays as it was during the results.
    if (!this.match.isLive) {
      if (this.match.phase !== 'finished') this.flags.reset()
      return
    }
    for (const { by, ...event } of this.flags.advance(this.time, this.players)) {
      this.messages.push({ to: null, type: 'flag', content: { ...event, by: by?.combatant.id ?? null } })
      if (event.event !== 'captured' || !by) continue
      by.score.captures++
      this.teamScores[by.team]++
    }
  }

  private run(player: ArenaPlayer, command: Command): void {
    const { combatant } = player
    // Everyone may walk around during the results, but no longer fight.
    const allowed = this.match.phase === 'finished' ? { ...command, fire: false } : command
    if (player.connected && player.revival?.tick(allowed, TICK_SECONDS)) {
      this.spawn(player)
      return
    }
    player.yaw = command.yaw
    player.pitch = command.pitch
    this.seenAt = Math.max(this.time - NETWORK.maxRewind, Math.min(this.time, command.seenAt))
    const { move, combat } = runCommand(this.level, this.combat, combatant, allowed)
    if (!isFiniteVec3(combatant.player.position) || !isFiniteVec3(combatant.player.velocity)) {
      this.spawn(player)
      return
    }
    if (this.match.isLive) this.count(player, combat)
    for (const event of [...combat, ...this.combat.collect(combatant, allowed)])
      this.handle(player, event, command)
    if (move.died) this.die(player, null, null)
  }

  private count(player: ArenaPlayer, events: readonly CombatEvent[]): void {
    const counted = events.filter(
      (event) => event.type !== 'playerHit' || !this.areTogether(player, this.players.get(event.victim.id)!),
    )
    player.statistics.record(counted, TICK_SECONDS)
  }

  /** Tells everyone what they did in the match that has just ended. */
  private report(): void {
    const ranking = [...this.players.values()].sort((a, b) => compareScores(a.score, b.score))
    const bots = ranking.filter(({ isBot }) => isBot).length
    ranking.forEach(({ combatant: { id }, isBot, team, score, statistics }, i) => {
      if (isBot) return
      const { mode, map } = this.rules
      const won = this.match.winner === (this.mode.teams ? String(team) : id)
      const { time: seconds, weapons } = statistics
      const content = {
        ...score,
        mode,
        map,
        won,
        rank: i + 1,
        players: ranking.length,
        bots,
        seconds,
        weapons,
      }
      this.messages.push({ to: id, type: 'report', content })
    })
  }

  private handle(player: ArenaPlayer, event: CombatEvent, { sequence, yaw, pitch }: Command): void {
    const { seat, combatant } = player
    const { id } = combatant
    switch (event.type) {
      case 'fired': {
        const { x, y, z } = combatant.player.position
        const position = vec3(x, y + DEFAULT_MOVEMENT.eyeHeight, z)
        this.effects.push({ type: 'shot', seat, weapon: event.weapon, id: sequence, position, yaw, pitch })
        break
      }
      case 'explosion':
        this.effects.push({ ...event, seat })
        break
      case 'collected':
        this.messages.push({ to: id, type: 'collected', content: this.combat.items.indexOf(event.item) })
        break
      case 'playerHit': {
        const { victim, weapon, damage, killed, from } = event
        const wounded = this.players.get(victim.id)!
        this.messages.push(
          { to: id, type: 'hit', content: { damage, killed } },
          { to: victim.id, type: 'hurt', content: from },
        )
        // Hurting a teammate earns nothing.
        if (!this.areTogether(player, wounded)) this.remember(wounded, id, damage)
        if (killed) this.die(wounded, player, weapon)
        break
      }
      case 'killed':
        this.die(player, player, event.weapon)
        break
    }
  }

  /** `killer` is the victim for an accident, null when the pit did it. */
  private die(victim: ArenaPlayer, killer: ArenaPlayer | null, weapon: WeaponId | null): void {
    if (victim.revival) return
    victim.revival = new Revival(respawnRule(this.rules))
    victim.combatant.fighter.health = Math.min(0, victim.combatant.fighter.health)
    const recent = [...victim.wounds].filter(([, { at }]) => this.time - at < MATCH.assist.seconds)
    // Whoever pushed someone into the pit deserves the frag.
    const [pusher, push] = recent.at(-1) ?? []
    const credited =
      killer ?? (push && this.time - push.at < MATCH.pushSeconds ? this.players.get(pusher!) : null) ?? victim
    this.messages.push({
      to: null,
      type: 'kill',
      content: { killer: credited.combatant.id, victim: victim.combatant.id, weapon },
    })
    if (!this.match.isLive) return
    victim.score.deaths++
    const frags = credited === victim || this.areTogether(credited, victim) ? -1 : 1
    credited.score.frags += frags
    if (this.mode.teams && !this.flags) this.teamScores[credited.team] += frags
    this.climb(credited)
    for (const [id, { damage }] of recent) {
      const helper = this.players.get(id)
      if (helper && helper !== credited && damage >= MATCH.assist.damage) helper.score.assists++
    }
  }

  /** Gives the weapon that goes with the score. */
  private climb({ score, combatant: { fighter } }: ArenaPlayer): void {
    const weapon = ladderWeapon(this.mode, score.frags)
    if (weapon) rearm(fighter, weapon)
  }

  /** Counts the damage someone received from an opponent, for assists and falls. */
  private remember({ wounds }: ArenaPlayer, attacker: string, damage: number): void {
    const old = wounds.get(attacker)
    const isFresh = old && this.time - old.at < MATCH.assist.seconds
    // Kept in the order of the last hits.
    wounds.delete(attacker)
    wounds.set(attacker, { damage: damage + (isFresh ? old.damage : 0), at: this.time })
  }

  private areTogether(a: ArenaPlayer, b: ArenaPlayer): boolean {
    return this.mode.teams && a.team === b.team
  }

  private sizeOf(team: Team): number {
    return [...this.players.values()].filter((player) => player.team === team).length
  }

  /** The smallest team, then the one that is losing. */
  private teamToJoin(): Team {
    if (!this.mode.teams) return 0
    const missing = this.sizeOf(0) - this.sizeOf(1) || this.teamScores[0] - this.teamScores[1]
    return missing > 0 ? 1 : 0
  }

  /** Between two matches, bots then whoever came last change teams until both have the same size. */
  private balance(): void {
    const excess = this.sizeOf(0) - this.sizeOf(1)
    if (Math.abs(excess) < 2) return
    const crowded: Team = excess > 0 ? 0 : 1
    const members = [...this.players.values()].filter(({ team }) => team === crowded)
    const moved = members.findLast(({ isBot }) => isBot) ?? members.at(-1)!
    moved.team = crowded === 0 ? 1 : 0
  }

  get hurtsTeammates(): boolean {
    return this.mode.teams && this.rules.friendlyFire
  }

  /** Everyone alive who may be shot without regret. */
  opponentsOf(player: ArenaPlayer): ArenaPlayer[] {
    return [...this.players.values()].filter(
      (other) => other !== player && !other.revival && !this.areTogether(player, other),
    )
  }

  private canPlay(): boolean {
    if (this.mode.teams && (this.sizeOf(0) === 0 || this.sizeOf(1) === 0)) return false
    return this.players.size >= this.mode.minPlayers
  }

  private sides(): Map<string, number> {
    return new Map<string, number>(
      this.mode.teams
        ? this.teamScores.map((frags, team) => [String(team), frags])
        : [...this.players].map(([id, { score }]) => [id, score.frags]),
    )
  }

  private restart(): void {
    this.combat.reset()
    this.teamScores.fill(0)
    this.flags?.reset()
    for (const player of this.players.values()) {
      player.score = createScore()
      player.statistics.reset()
      player.combatant.projectiles = []
      // Away from the points already given.
      player.combatant.player.position = vec3(0, 1e4, 0)
    }
    for (const player of this.players.values()) this.spawn(player)
  }

  private spawn(player: ArenaPlayer): void {
    const point = this.chooseSpawn(player)
    player.combatant.player = this.level.spawn(point)
    player.combatant.fighter = this.combat.createFighter()
    this.climb(player)
    player.combatant.fighter.cooldown = 0
    player.revival = null
    player.wounds.clear()
    player.history = new PoseHistory()
    player.spawnedAt = this.time
    player.spawns++
    player.spawnYaw = degreesToRadians(point.yaw)
    player.yaw = player.spawnYaw
    player.pitch = 0
  }

  /** With flags, teams come back on their own side. */
  spawnsOf(team: Team): readonly SpawnPoint[] {
    const { spawns } = this.level.map
    if (!this.flags) return spawns
    const distance = ({ position: [x, , z] }: SpawnPoint, { home }: { home: Vec3 }) =>
      Math.hypot(x - home.x, z - home.z)
    const [own, other] = team === 0 ? this.flags.all : [this.flags.all[1], this.flags.all[0]]
    return spawns.filter((point) => distance(point, own) < distance(point, other))
  }

  /** A random point among those far from the opponents, or the farthest one. */
  private chooseSpawn(player: ArenaPlayer): SpawnPoint {
    const others = this.opponentsOf(player).map(({ combatant }) => combatant.player.position)
    const rated = this.spawnsOf(player.team).map((point) => {
      const [x, y, z] = point.position
      const nearest = Math.min(
        SAFE_DISTANCE,
        ...others.map((other) => Math.hypot(other.x - x, other.y - y, other.z - z)),
      )
      return { point, score: nearest + Math.random() }
    })
    return rated.reduce((best, candidate) => (candidate.score > best.score ? candidate : best)).point
  }

  /** Records what the snapshot of this step shows, since clients interpolate between snapshots. */
  private record(): void {
    for (const { history, combatant, yaw, pitch } of this.players.values()) {
      const { position, velocity, grounded } = combatant.player
      history.push(this.time, { position: { ...position }, velocity: { ...velocity }, yaw, pitch, grounded })
    }
  }

  private rivalsOf(self: Combatant, rewound: boolean): Rival[] {
    const rivals: Rival[] = []
    const player = this.players.get(self.id)!
    for (const other of this.players.values()) {
      const { combatant, history, revival, spawnedAt } = other
      if (combatant === self || revival) continue
      // Shots go through teammates, like players do.
      if (!this.rules.friendlyFire && this.areTogether(player, other)) continue
      // Whoever came back since then was not there.
      if (rewound && spawnedAt > this.seenAt) continue
      const seen = rewound ? history.at(this.seenAt) : null
      rivals.push({ combatant, feet: seen?.position ?? combatant.player.position })
    }
    return rivals
  }
}
