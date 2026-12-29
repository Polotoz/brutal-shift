import type { MovementConfig } from '../configuration/movement.ts'
import type { JumpPad, MapDefinition, SpawnPoint, Volume } from '../maps/types.ts'
import { stepPlayer } from '../movement/controller.ts'
import { createPlayerState, type MoveEvents, type PlayerInput, type PlayerState } from '../movement/state.ts'
import { CollisionWorld } from '../physics/collisionWorld.ts'
import { fromTuple, horizontalLength, isFiniteVec3, vec3, type Vec3 } from '../types/vec3.ts'

export interface TickEvents extends MoveEvents {
  jumpPad: string | null
  /** Set when a teleporter was used; the view must turn to `yaw` (radians). */
  teleport: { id: string; yaw: number } | null
  /** The player fell into a kill volume or ended up in an invalid position. */
  died: boolean
}

/** Slowest speed at which a teleporter spits a player out, so that nobody blocks the exit. */
const TELEPORT_EXIT_SPEED = 6
const PAD_TRIGGER_HEIGHT = 0.5

export const degreesToRadians = (degrees: number): number => (degrees * Math.PI) / 180

/** Ballistic velocity going from `from` to `to`, peaking `apex` meters above the higher end. */
export function launchVelocity(from: Vec3, to: Vec3, apex: number, gravity: number): Vec3 {
  const peak = Math.max(from.y, to.y) + apex
  const rise = Math.sqrt((2 * (peak - from.y)) / gravity)
  const fall = Math.sqrt((2 * (peak - to.y)) / gravity)
  const time = rise + fall
  return vec3((to.x - from.x) / time, gravity * rise, (to.z - from.z) / time)
}

/** A map loaded for simulation: collision world plus gameplay triggers. Runs headless. */
export class Level {
  readonly map: MapDefinition
  readonly world: CollisionWorld
  readonly config: Readonly<MovementConfig>

  /** `config` is read live on every tick, except the capsule size which is fixed here. */
  constructor(
    map: MapDefinition,
    config: Readonly<MovementConfig>,
    world = new CollisionWorld(
      map.brushes.filter((b) => !b.decorative),
      config.height,
      config.radius,
    ),
  ) {
    this.map = map
    this.config = config
    this.world = world
  }

  /** The same place with other rules of movement. Shares the collisions, so the capsule must not change. */
  with(config: Readonly<MovementConfig>): Level {
    return new Level(this.map, config, this.world)
  }

  spawn(point: SpawnPoint): PlayerState {
    const state = createPlayerState(fromTuple(point.position))
    this.world.depenetrate(state.position)
    return state
  }

  tick(state: PlayerState, input: PlayerInput, dt: number): TickEvents {
    const move = stepPlayer(state, input, this.config, this.world, dt)
    const events: TickEvents = { ...move, jumpPad: null, teleport: null, died: false }

    if (
      !isFiniteVec3(state.position) ||
      !isFiniteVec3(state.velocity) ||
      !this.contains(this.map.bounds, state)
    ) {
      events.died = true
      return events
    }
    events.died = this.map.killVolumes.some((v) => this.contains(v, state))

    for (const pad of this.map.jumpPads) {
      if (!this.isOnPad(pad, state)) continue
      const launch = launchVelocity(
        fromTuple(pad.position),
        fromTuple(pad.target),
        pad.apex,
        this.config.gravity,
      )
      if (state.velocity.y > launch.y * 0.5) continue
      state.velocity = launch
      state.grounded = false
      events.jumpPad = pad.id
    }

    for (const teleporter of this.map.teleporters) {
      if (!this.contains(teleporter.trigger, state)) continue
      const yaw = degreesToRadians(teleporter.destination.yaw)
      const speed = Math.max(horizontalLength(state.velocity), TELEPORT_EXIT_SPEED)
      state.position = fromTuple(teleporter.destination.position)
      state.velocity = vec3(-Math.sin(yaw) * speed, 0, -Math.cos(yaw) * speed)
      state.grounded = false
      events.teleport = { id: teleporter.id, yaw }
      break
    }
    return events
  }

  areaAt(position: Vec3): string {
    const middle = position.y + this.config.height / 2
    const area = this.map.areas.find(
      ({ volume: { min, max } }) =>
        position.x >= min[0] &&
        position.x <= max[0] &&
        middle >= min[1] &&
        middle <= max[1] &&
        position.z >= min[2] &&
        position.z <= max[2],
    )
    return area?.name ?? this.map.name
  }

  dispose(): void {
    this.world.dispose()
  }

  private isOnPad(pad: JumpPad, state: PlayerState): boolean {
    const [x, y, z] = pad.position
    const height = state.position.y - y
    return (
      height > -0.2 &&
      height < PAD_TRIGGER_HEIGHT &&
      Math.hypot(state.position.x - x, state.position.z - z) < pad.radius
    )
  }

  /** True when the middle of the player is inside the volume. */
  private contains({ min, max }: Volume, state: PlayerState): boolean {
    const { x, y, z } = state.position
    const middle = y + this.config.height / 2
    return x >= min[0] && x <= max[0] && middle >= min[1] && middle <= max[1] && z >= min[2] && z <= max[2]
  }
}
