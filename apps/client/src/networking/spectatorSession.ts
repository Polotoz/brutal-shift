import {
  addScaled,
  createFighter,
  createPlayerState,
  DEFAULT_MOVEMENT,
  TICK_SECONDS,
  vec3,
  viewDirection,
  type Fighter,
  type Level,
  type PlayerCommand,
  type PlayerState,
  type Vec3,
} from '@brutal-shift/shared'
import { RoomView, type RemotePlayer, type ViewListener } from './roomView.ts'
import { leaveQuietly, type ArenaRoom } from './server.ts'

/** Of the free camera, m/s. */
const FLIGHT_SPEED = 16

/** A room seen without playing: through the eyes of a player, or from a camera that flies anywhere. */
export abstract class SpectatorSession extends RoomView {
  /** Where the camera is, as if it were a player. */
  readonly state: PlayerState = createPlayerState()
  fighter: Fighter = createFighter()
  /** Session of the player whose eyes are used, null for the free camera. */
  target: string | null = null
  /** Where the camera must look, null when the spectator decides. */
  look: { yaw: number; pitch: number } | null = null
  /** Speed of what is shown. */
  protected pace = 1
  private held = { fire: false, jump: false }

  /** Starts behind whoever is winning. Call it once the first snapshot has been read. */
  protected begin(): void {
    const [x, y, z] = this.level.map.spawns[0]!.position
    Object.assign(this.state.position, { x, y, z })
    this.target = this.scores[0]?.id ?? null
  }

  /** Null while someone alive is followed: like the player of a RoomSession. */
  get deadFor(): number | null {
    return this.look ? null : 0
  }

  get targetName(): string | null {
    return this.target && this.nameOf(this.target)
  }

  interpolatedPosition(): Vec3 {
    return this.state.position
  }

  advance(frameSeconds: number, input: PlayerCommand): number {
    this.input = input
    if (input.fire && !this.held.fire) this.followNext()
    if (input.jump && !this.held.jump) this.target = null
    this.held = { fire: input.fire, jump: input.jump }
    this.loop.advance(frameSeconds * this.pace)
    const everyone = super.others(performance.now() / 1000)
    if (this.target && !this.room.state.players.has(this.target)) this.target = null
    const followed = everyone.find(({ id }) => id === this.target)
    this.look = followed ? { yaw: followed.pose.yaw, pitch: followed.pose.pitch } : null
    if (followed) {
      const { position, velocity, grounded } = followed.pose
      Object.assign(this.state, { position: { ...position }, velocity, grounded })
      if (this.fighter.weapon !== followed.weapon) this.fighter = createFighter(followed.weapon)
    } else {
      Object.assign(this.state, { velocity: vec3(), grounded: false })
      if (!this.target) this.fly(input, frameSeconds)
    }
    // Always taken into account, unlike commands waiting for a tick.
    return 1
  }

  /** The eyes in use have no body to show. */
  override others(): readonly RemotePlayer[] {
    return this.displayed.filter(({ id }) => id !== this.target)
  }

  protected override isEyes(id: string): boolean {
    return id === this.target
  }

  protected override tick(): void {
    // Their explosions are announced by the server.
    this.combat.act(this.ghost, { ...this.input, fire: false, weapon: null }, TICK_SECONDS, 0)
  }

  /** In the order of the seats, which does not change with the score. */
  private followNext(): void {
    const ids = [...this.room.state.players].sort(([, a], [, b]) => a.seat - b.seat).map(([id]) => id)
    this.target = ids[(ids.indexOf(this.target ?? '') + 1) % ids.length] ?? null
  }

  private fly({ forward, right, jump, yaw, pitch }: PlayerCommand, dt: number): void {
    const { position } = this.state
    const step = FLIGHT_SPEED * dt
    addScaled(position, viewDirection(yaw, pitch), forward * step)
    addScaled(position, vec3(Math.cos(yaw), 0, -Math.sin(yaw)), right * step)
    if (jump) position.y += step
    const { min, max } = this.level.map.bounds
    const { eyeHeight } = DEFAULT_MOVEMENT
    position.x = Math.max(min[0], Math.min(max[0], position.x))
    position.y = Math.max(min[1] - eyeHeight, Math.min(max[1] - eyeHeight, position.y))
    position.z = Math.max(min[2], Math.min(max[2], position.z))
  }
}

/** Watching a room of the server. */
export class LiveSession extends SpectatorSession {
  private readonly visit: ArenaRoom

  constructor(room: ArenaRoom, level: Level, listener: ViewListener) {
    super(room, level, listener)
    this.visit = room
    this.listen(room)
    this.receive()
    this.begin()
  }

  override leave(): void {
    leaveQuietly(this.visit)
  }
}
