import { beforeAll, describe, expect, it } from 'vitest'
import {
  createPlayerState,
  DEFAULT_MOVEMENT,
  initPhysics,
  Level,
  MAPS,
  TICK_SECONDS,
  vec3,
  type PlayerState,
  type TickEvents,
} from '../src/index.ts'
import { FORWARD, IDLE } from './helpers.ts'

let level: Level
beforeAll(async () => {
  await initPhysics()
  level = new Level(MAPS['sector-09'], { ...DEFAULT_MOVEMENT })
})

function run(state: PlayerState, ticks: number, input = IDLE): TickEvents[] {
  return Array.from({ length: ticks }, () => level.tick(state, input, TICK_SECONDS))
}

describe('SECTOR 09', () => {
  it('teleports to the upper deck, keeping speed and turning the view', () => {
    const state = createPlayerState(vec3(-25, 0.02, -31))
    state.velocity.z = -12
    const jumping = { ...IDLE, jump: true }
    const teleport = run(state, 60, jumping).find((e) => e.teleport)?.teleport
    expect(teleport?.id).toBe('transfer-gate')
    expect(state.position.y).toBeGreaterThan(5.9)
    expect(state.velocity.z).toBeLessThan(-11)
  })

  it('kills players falling into the pit', () => {
    const state = createPlayerState(vec3(4.6, 1, 0))
    expect(run(state, 240).some((e) => e.died)).toBe(true)
  })

  it('reports invalid positions as deaths instead of propagating them', () => {
    const state = createPlayerState(vec3(NaN, 1, 0))
    expect(run(state, 1)[0]!.died).toBe(true)
    expect(run(createPlayerState(vec3(200, 1, 0)), 1)[0]!.died).toBe(true)
  })

  it.each([
    ['COOLING ramp', vec3(-28, 0.1, -17), Math.PI, 260, 6],
    ['COOLING stairs down', vec3(-22, 0.1, 16), 0, 220, -5],
    ['FOUNDRY stairs', vec3(24, 0.1, 14), 0, 220, 6],
    ['TRANSFER stairs', vec3(26, 0.1, -35.8), Math.PI / 2, 240, 6],
    ['UPPER DECK ramp', vec3(-28, 0.1, 35), -Math.PI / 2, 260, 6],
    ['UPPER DECK stairs', vec3(27, 0.1, 35.5), Math.PI / 2, 260, 6],
  ])('%s is climbable by just walking', (_, start, yaw, ticks, height) => {
    const state = createPlayerState(start)
    run(state, ticks, { ...FORWARD, yaw })
    expect(state.position.y).toBeCloseTo(height, 1)
  })

  it('the broken bridge is crossed with a running jump, not by walking', () => {
    const cross = (jumpAt: number) => {
      const state = createPlayerState(vec3(25.8, 6.02, -31.8))
      for (let i = 0; i < 200; i++) {
        const jump = state.position.x < jumpAt
        level.tick(state, { ...FORWARD, yaw: Math.PI / 2, jump }, TICK_SECONDS)
        if (state.position.x < 17) break
      }
      return state.position.y
    }
    expect(cross(23.4)).toBeGreaterThan(5.9)
    expect(cross(-99)).toBeLessThan(5)
  })
})
