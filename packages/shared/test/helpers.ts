import { DEFAULT_MOVEMENT, type MovementConfig } from '../src/configuration/movement.ts'
import { TICK_SECONDS } from '../src/configuration/simulation.ts'
import type { Brush } from '../src/maps/types.ts'
import { stepPlayer } from '../src/movement/controller.ts'
import {
  createPlayerState,
  type MoveEvents,
  type PlayerInput,
  type PlayerState,
} from '../src/movement/state.ts'
import { CollisionWorld } from '../src/physics/collisionWorld.ts'
import { vec3, type Vec3 } from '../src/types/vec3.ts'

export const IDLE: PlayerInput = { forward: 0, right: 0, jump: false, yaw: 0 }
export const FORWARD: PlayerInput = { ...IDLE, forward: 1 }

export const box = (
  min: readonly [number, number, number],
  max: readonly [number, number, number],
): Brush => ({
  type: 'box',
  min,
  max,
  material: 'concrete',
})
export const FLOOR = box([-500, -1, -500], [500, 0, 500])

/** A player in a tiny world. Forward (yaw 0) is -Z. */
export class Sandbox {
  readonly config: MovementConfig
  readonly world: CollisionWorld
  readonly state: PlayerState
  constructor(brushes: Brush[], position: Vec3 = vec3(), config: Partial<MovementConfig> = {}) {
    this.config = { ...DEFAULT_MOVEMENT, ...config }
    this.world = new CollisionWorld(brushes, this.config.height, this.config.radius)
    this.state = createPlayerState(position)
    this.run(2)
  }

  step(input: PlayerInput = IDLE): MoveEvents {
    return stepPlayer(this.state, input, this.config, this.world, TICK_SECONDS)
  }

  run(ticks: number, input: PlayerInput | ((tick: number) => PlayerInput) = IDLE): MoveEvents[] {
    return Array.from({ length: ticks }, (_, i) => this.step(typeof input === 'function' ? input(i) : input))
  }

  get speed(): number {
    return Math.hypot(this.state.velocity.x, this.state.velocity.z)
  }
}
