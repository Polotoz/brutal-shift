import {
  COMMANDS_MESSAGE,
  decodeStatus,
  EFFECTS_MESSAGE,
  encodeCommands,
  NETWORK,
  Prediction,
  quantizeCommand,
  SIMULATION,
  STATUS_MESSAGE,
  TICK_SECONDS,
  vec3,
  type Combatant,
  type Command,
  type Effect,
  type Fighter,
  type Level,
  type MatchReport,
  type PlayerCommand,
  type PlayerState,
  type Projectile,
  type Rival,
  type RoomMessages,
  type Status,
  type TickEvents,
  type Vec3,
} from '@brutal-shift/shared'
import { Recorder } from '../replay/recorder.ts'
import { bodyOf, RoomView, type RoomEvent, type ViewListener } from './roomView.ts'
import { leaveQuietly, type ArenaConnection, type ArenaRoom } from './server.ts'

export interface RoomListener extends ViewListener {
  onTick(events: TickEvents): void
  /** The player was moved discontinuously and must now look toward `yaw` (radians). */
  onRelocated(yaw: number): void
  /** The server put the player back on a spawn point. */
  onRespawned(): void
  /** The match is over, and recorded. */
  onReport(report: MatchReport, recorder: Recorder): void
}

const PING_SECONDS = 1
const COMMANDS_PER_MESSAGE = SIMULATION.tickRate / NETWORK.serverRate
/** A room seen by one of its players: predicts the local player and their weapon. */
export class RoomSession extends RoomView<RoomListener> {
  /** The server always allows holding jump: someone who prefers pressing it each time does it here. */
  holdToJump = true
  /** Seconds since death, null while alive. */
  deadFor: number | null = null
  private readonly visit: ArenaRoom
  /** Keeps the match being played. */
  private readonly recorder = new Recorder()
  private readonly prediction: Prediction
  private readonly previous: Vec3
  /** Own explosions already shown, until the server confirms them. */
  private readonly exploded = new Set<number>()
  private outbox: Command[] = []
  private sequence: number
  private spawns: number
  private jumped = false
  private untilPing = 0

  constructor({ room, status }: ArenaConnection, level: Level, listener: RoomListener) {
    super(room, level, listener)
    this.visit = room
    this.spawns = status.spawns
    this.sequence = status.acknowledged
    const { player, fighter } = status
    const self: Combatant = { id: room.sessionId, player, fighter, projectiles: [] }
    this.prediction = new Prediction(level, this.combat, self, {
      ...this.input,
      sequence: status.acknowledged,
      seenAt: 0,
    })
    this.previous = { ...player.position }

    this.listen(room)
    room.onMessage(STATUS_MESSAGE, (bytes: Uint8Array) => {
      this.traffic.received += bytes.length
      this.reconcile(decodeStatus(bytes))
    })
    this.on('hit', (hit) => listener.onEvents([{ type: 'hit', ...hit }]))
    this.on('hurt', (from) => listener.onEvents([{ type: 'hurt', health: 0, armor: 0, from }]))
    this.on('report', (report) => listener.onReport(report, this.recorder))
    this.on('kill', (kill) => this.recorder.kill(kill))
    this.on('flag', (flag) => this.recorder.flag(flag))
    room.onMessage(EFFECTS_MESSAGE, (bytes: Uint8Array) => this.recorder.effects(bytes))
    this.on('collected', (index) => {
      const item = this.combat.items[index]
      if (item) listener.onEvents([{ type: 'collected', item }])
    })
    this.start(status)
  }

  override leave(): void {
    leaveQuietly(this.visit)
  }

  override get state(): PlayerState {
    return this.prediction.self.player
  }

  get fighter(): Fighter {
    return this.prediction.self.fighter
  }

  /** Everything flying: own projectiles are predicted, the others follow the server. */
  override get projectiles(): readonly Projectile[] {
    return [...this.prediction.self.projectiles, ...this.ghost.projectiles]
  }

  get corrections(): number {
    return this.prediction.corrections
  }

  /** Commands the server has not answered yet. */
  get pending(): number {
    return this.prediction.pending
  }

  /** Returns the number of ticks simulated: with none, `input` has had no effect yet. */
  advance(frameSeconds: number, input: PlayerCommand): number {
    this.input = input
    if (!this.connected) return 0
    this.untilPing -= frameSeconds
    if (this.untilPing <= 0) {
      this.untilPing = PING_SECONDS
      this.visit.ping((milliseconds) => (this.ping = milliseconds))
    }
    this.prediction.smooth(frameSeconds)
    const ticks = this.loop.advance(frameSeconds)
    if (this.outbox.length >= COMMANDS_PER_MESSAGE) {
      const bytes = encodeCommands(this.outbox, this.ping)
      this.visit.sendBytes(COMMANDS_MESSAGE, bytes)
      this.traffic.sent += bytes.length
      this.outbox = []
    }
    return ticks
  }

  /** Feet position between the last two ticks, corrections smoothed out. */
  interpolatedPosition(): Vec3 {
    const { previous } = this
    const { position } = this.state
    const { offset } = this.prediction
    const { alpha } = this.loop
    return vec3(
      previous.x + (position.x - previous.x) * alpha + offset.x,
      previous.y + (position.y - previous.y) * alpha + offset.y,
      previous.z + (position.z - previous.z) * alpha + offset.z,
    )
  }

  private on<T extends keyof RoomMessages>(type: T, handle: (content: RoomMessages[T]) => void): void {
    this.visit.onMessage(type, handle)
  }

  private start({ spawnYaw }: Status): void {
    this.listener.onRelocated(spawnYaw)
    this.receive()
  }

  private reconcile(status: Status): void {
    const { corrections } = this.prediction
    const before = { ...this.state.position }
    this.prediction.reconcile(status)
    if (this.prediction.corrections !== corrections) {
      // The last tick was simulated again: move its starting point as well.
      const { position } = this.state
      this.previous.x += position.x - before.x
      this.previous.y += position.y - before.y
      this.previous.z += position.z - before.z
    }
    if (status.spawns === this.spawns) return
    this.spawns = status.spawns
    this.deadFor = null
    this.statistics.cancelJump()
    this.listener.onRelocated(status.spawnYaw)
    this.listener.onRespawned()
  }

  protected override isEyes(id: string): boolean {
    return this.isSelf(id)
  }

  protected override tick(): void {
    Object.assign(this.previous, this.state.position)
    if (!this.input.jump) this.jumped = false
    const command = quantizeCommand({
      ...this.input,
      sequence: ++this.sequence,
      jump: this.input.jump && (this.holdToJump || !this.jumped),
      // The server refuses shots during the results.
      fire: this.input.fire && !this.isFinished,
      seenAt: this.displayedAt,
    })
    const { move, combat } = this.prediction.predict(command)
    // Their explosions are announced by the server.
    this.combat.act(this.ghost, command, TICK_SECONDS, 0)
    if (move.jumped) this.jumped = true
    this.outbox.push(command)
    this.statistics.record(this.state, move, this.previous)
    this.deadFor = this.fighter.health > 0 ? null : (this.deadFor ?? 0) + TICK_SECONDS
    if (move.teleport) {
      Object.assign(this.previous, this.state.position)
      this.statistics.cancelJump()
      this.input = { ...this.input, yaw: move.teleport.yaw, pitch: 0 }
      this.listener.onRelocated(move.teleport.yaw)
    }
    this.listener.onTick(move)
    for (const event of combat) if (event.type === 'explosion') this.exploded.add(event.id)
    this.listener.onEvents(combat)
  }

  protected override receive(): void {
    this.recorder.snapshot(this.visit.state)
    super.receive()
  }

  protected override removeProjectiles(): void {
    super.removeProjectiles()
    this.prediction.removeProjectiles(() => true)
  }

  protected override interpret(effect: Effect): RoomEvent[] {
    if (this.room.state.players.get(this.room.sessionId)?.seat !== effect.seat) return super.interpret(effect)
    // Predicted already.
    if (effect.type === 'shot') return []
    const { id } = effect
    this.prediction.removeProjectiles((other) => other === id)
    // Shown already, unless it hit someone.
    return this.exploded.delete(id) ? [] : [effect]
  }

  protected override bodies(): Rival[] {
    const others = super.bodies()
    return this.deadFor === null ? [...others, bodyOf(this.room.sessionId, this.state.position)] : others
  }

  protected override setConnected(connected: boolean): void {
    this.outbox = []
    super.setConnected(connected)
  }
}
