import {
  Combat,
  decodeCommands,
  decodeEffects,
  decodeStatus,
  DEFAULT_MOVEMENT,
  encodeCommands,
  encodeEffects,
  encodeStatus,
  initPhysics,
  Level,
  NETWORK,
  Prediction,
  quantizeCommand,
  MAPS,
  defaultRules,
  vec3,
  type Command,
  type CombatEvent,
  type Effect,
  type RoomRules,
  type Status,
  type Vec3,
} from '@brutal-shift/shared'
import { ArenaGame, type ArenaPlayer, type OutgoingMessage } from '../src/game/arenaGame.ts'

export const STEP = 1 / NETWORK.serverRate
export type Input = Partial<Omit<Command, 'sequence'>>

await initPhysics()
export const level = new Level(MAPS['sector-09'], { ...DEFAULT_MOVEMENT })

export const command = (sequence: number, input: Input = {}): Command =>
  quantizeCommand({
    sequence,
    forward: 0,
    right: 0,
    jump: false,
    fire: false,
    weapon: null,
    yaw: 0,
    pitch: 0,
    seenAt: 1e6,
    ...input,
  })

/** Yaw and pitch from the eyes of someone standing on `from` to `to`. */
export function aim(from: Vec3, to: Vec3): { yaw: number; pitch: number } {
  const [x, y, z] = [to.x - from.x, to.y - from.y - DEFAULT_MOVEMENT.eyeHeight, to.z - from.z]
  return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) }
}

/** A game whose players send two commands per step, without any network. */
export class Arena {
  readonly game: ArenaGame
  readonly messages: OutgoingMessage[] = []
  readonly effects: Effect[] = []
  private readonly sequences = new Map<ArenaPlayer, number>()

  constructor(rules: Partial<RoomRules> = {}) {
    this.game = new ArenaGame(level, { ...defaultRules(rules.mode ?? 'ffa', 'sector-09'), ...rules })
  }

  join(id: string, position?: Vec3): ArenaPlayer {
    const player = this.game.join(id)
    if (position) this.place(player, position)
    return player
  }

  place(player: ArenaPlayer, position: Vec3): void {
    Object.assign(player.combatant.player, { position: { ...position }, velocity: vec3(), grounded: false })
  }

  /** Runs steps during which each player keeps doing the same thing. */
  run(seconds: number, inputs = new Map<ArenaPlayer, Input>()): void {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      for (const player of this.game.players.values()) {
        const sequence = this.sequences.get(player) ?? 0
        const input = inputs.get(player)
        player.queue.receive([command(sequence + 1, input), command(sequence + 2, input)])
        this.sequences.set(player, sequence + 2)
      }
      const { effects, messages } = this.game.advance()
      this.effects.push(...effects)
      this.messages.push(...messages)
    }
  }

  of<T extends OutgoingMessage['type']>(type: T): Extract<OutgoingMessage, { type: T }>[] {
    return this.messages.filter((m): m is Extract<OutgoingMessage, { type: T }> => m.type === type)
  }
}

/** A slow but ordered connection. `delay` gives the seconds taken by the next message. */
export function link<T>(delay: () => number) {
  const messages: { at: number; content: T }[] = []
  let last = 0
  return {
    send: (now: number, content: T) => {
      last = Math.max(last, now + delay())
      messages.push({ at: last, content })
    },
    receive: (now: number): T[] => {
      const ready = messages.filter(({ at }) => at <= now).length
      return messages.splice(0, ready).map(({ content }) => content)
    },
  }
}

/** Real client prediction in front of an ArenaGame, through a simulated connection. */
export class RemoteClient {
  readonly prediction: Prediction
  readonly events: CombatEvent[] = []
  readonly effects: Effect[] = []
  sequence = 0
  private readonly player: ArenaPlayer
  private readonly game: ArenaGame
  private readonly up
  private readonly down

  constructor(game: ArenaGame, player: ArenaPlayer, delay: () => number) {
    this.game = game
    this.player = player
    this.up = link<Uint8Array>(delay)
    this.down = link<{ status: Uint8Array; effects: Uint8Array }>(delay)
    const { fighter, player: state } = decodeStatus(encodeStatus(game.status(player.combatant.id)))
    this.prediction = new Prediction(
      game.level,
      new Combat(game.level, game.level.config, [], game.combat.arsenal),
      { id: player.combatant.id, player: state, fighter, projectiles: [] },
      command(0),
    )
  }

  /** Call it before each step of the game. */
  play(now: number, input: (sequence: number) => Input): void {
    for (const { status, effects } of this.down.receive(now)) {
      this.effects.push(...decodeEffects(effects))
      this.prediction.reconcile(decodeStatus(status))
    }
    const commands = [1, 2].map(() => command(++this.sequence, input(this.sequence)))
    for (const next of commands) this.events.push(...this.prediction.predict(next).combat)
    this.prediction.smooth(STEP)
    this.up.send(now, encodeCommands(commands, 0))
    for (const bytes of this.up.receive(now))
      this.game.receive(this.player.combatant.id, decodeCommands(bytes)!.commands)
  }

  /** Call it after each step of the game. */
  listen(now: number, effects: Effect[]): void {
    this.down.send(now, { status: encodeStatus(this.status), effects: encodeEffects(effects) })
  }

  private get status(): Status {
    return this.game.status(this.player.combatant.id)
  }

  get shown(): Vec3 {
    const { self, offset } = this.prediction
    const { x, y, z } = self.player.position
    return vec3(x + offset.x, y + offset.y, z + offset.z)
  }
}

export const randomDelay = (base: number, jitter: number) => {
  let seed = 7
  return () => base + ((seed = (seed * 16807) % 2147483647) / 2147483647) * jitter
}
