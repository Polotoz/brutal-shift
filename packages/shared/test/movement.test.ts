import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_MOVEMENT } from '../src/configuration/movement.ts'
import { TICK_SECONDS } from '../src/configuration/simulation.ts'
import type { Brush } from '../src/maps/types.ts'
import { MovementStatistics } from '../src/movement/statistics.ts'
import type { PlayerInput } from '../src/movement/state.ts'
import { initPhysics } from '../src/physics/collisionWorld.ts'
import { FixedStepLoop } from '../src/simulation/fixedStepLoop.ts'
import { vec3 } from '../src/types/vec3.ts'
import { box, FLOOR, FORWARD, IDLE, Sandbox } from './helpers.ts'

beforeAll(initPhysics)

const BASE = DEFAULT_MOVEMENT.groundSpeed

/** Classic strafe jumping: hold forward + one side and aim so that the wish direction leads velocity. */
function strafeJump(sandbox: Sandbox, tick: number): PlayerInput {
  const { velocity, grounded } = sandbox.state
  const side = Math.floor(tick / 80) % 2 === 0 ? 1 : -1
  const heading = Math.atan2(-velocity.x, -velocity.z)
  const speed = sandbox.speed
  const lead = speed > BASE ? Math.acos((BASE - 0.1) / speed) : 0
  // Forward + right is 45 degrees to the right of the view.
  const yaw = heading - side * lead + side * (Math.PI / 4)
  return { forward: 1, right: side, jump: grounded || velocity.y > 0, yaw }
}

describe('ground movement', () => {
  it('accelerates to base speed quickly and never beyond it', () => {
    const s = new Sandbox([FLOOR])
    s.run(12, FORWARD)
    expect(s.speed).toBeGreaterThan(BASE * 0.6)
    s.run(120, FORWARD)
    expect(s.speed).toBeCloseTo(BASE, 1)
    expect(s.state.velocity.z).toBeLessThan(0)
  })

  it('gives diagonals no speed advantage', () => {
    const s = new Sandbox([FLOOR])
    s.run(240, { ...IDLE, forward: 1, right: 1 })
    expect(s.speed).toBeCloseTo(BASE, 1)
  })

  it('stops completely through friction', () => {
    const s = new Sandbox([FLOOR])
    s.run(120, FORWARD)
    s.run(12)
    expect(s.speed).toBeLessThan(BASE)
    s.run(80)
    expect(s.speed).toBe(0)
  })

  it('bleeds excess speed gradually rather than capping it', () => {
    const s = new Sandbox([FLOOR])
    s.state.velocity.z = -20
    s.step(FORWARD)
    expect(s.speed).toBeGreaterThan(18.5)
  })
})

describe('air movement', () => {
  it('conserves horizontal momentum without input', () => {
    const s = new Sandbox([FLOOR], vec3(0, 50, 0))
    s.state.velocity.x = 17
    s.run(120)
    expect(s.state.velocity.x).toBeCloseTo(17, 6)
  })

  it('cannot reverse direction instantly', () => {
    const s = new Sandbox([FLOOR], vec3(0, 50, 0))
    s.state.velocity.z = -10
    s.run(30, { ...IDLE, forward: -1 })
    expect(s.state.velocity.z).toBeLessThan(-5)
  })

  it('turns with air control without gaining speed', () => {
    const s = new Sandbox([FLOOR], vec3(0, 50, 0))
    s.state.velocity.z = -12
    s.run(60, { ...FORWARD, yaw: Math.PI / 6 })
    expect(s.state.velocity.x).toBeLessThan(-2)
    expect(s.speed).toBeLessThan(12.5)
  })
})

describe('jumping', () => {
  it('reaches the ballistic height and airtime', () => {
    const s = new Sandbox([FLOOR])
    const { jumpVelocity: v, gravity: g } = DEFAULT_MOVEMENT
    let peak = 0
    let ticks = 0
    s.step({ ...IDLE, jump: true })
    do {
      peak = Math.max(peak, s.state.position.y)
      s.step()
      ticks++
    } while (!s.state.grounded)
    expect(peak).toBeCloseTo((v * v) / (2 * g), 1)
    expect(ticks * TICK_SECONDS).toBeCloseTo((2 * v) / g, 1)
  })

  it('keeps all its speed while bunny hopping', () => {
    const s = new Sandbox([FLOOR])
    s.state.velocity.z = -16
    const events = s.run(600, { ...IDLE, jump: true })
    expect(events.filter((e) => e.jumped).length).toBeGreaterThan(6)
    expect(s.speed).toBeCloseTo(16, 3)
  })

  it('needs a new key press per jump in manual mode', () => {
    const s = new Sandbox([FLOOR], vec3(), { autoBunnyHop: false })
    expect(s.run(400, { ...IDLE, jump: true }).filter((e) => e.jumped)).toHaveLength(1)
    s.step()
    expect(s.step({ ...IDLE, jump: true }).jumped).toBe(true)
  })

  it('forgives a jump just after a ledge, but not later nor after another jump', () => {
    const jumpAfter = (ticks: number) => {
      const s = new Sandbox([box([-5, 0, -5], [5, 10, 5])], vec3(0, 10, 0))
      while (s.state.grounded) s.step(FORWARD)
      s.run(ticks, FORWARD)
      return s.run(20, { ...FORWARD, jump: true }).filter(({ jumped }) => jumped).length
    }
    expect(jumpAfter(6)).toBe(1)
    expect(jumpAfter(14)).toBe(0)
    const s = new Sandbox([FLOOR])
    expect(s.run(12, { ...IDLE, jump: true }).filter(({ jumped }) => jumped)).toHaveLength(1)
  })

  it('does not add a jump to a throw', () => {
    const s = new Sandbox([FLOOR])
    s.state.velocity.y = 9
    s.state.grounded = false
    expect(s.run(12, { ...IDLE, jump: true }).filter(({ jumped }) => jumped)).toHaveLength(0)
  })

  it('gains speed well beyond the base speed through strafe jumping', () => {
    const s = new Sandbox([FLOOR])
    s.run(60, FORWARD)
    s.run(120 * 8, (tick) => strafeJump(s, tick))
    expect(s.speed).toBeGreaterThan(BASE * 1.5)
  })

  it('leaves the first jump faster than base speed with a circle jump', () => {
    const s = new Sandbox([FLOOR])
    s.run(40, FORWARD)
    s.run(20, (i) => ({ ...IDLE, forward: 1, right: 1, yaw: Math.PI / 4 - i * 0.035 }))
    expect(s.speed).toBeGreaterThan(BASE * 1.05)
  })

  it('jumps higher off a ramp', () => {
    const ramp: Brush = { type: 'ramp', min: [-5, 0, -20], max: [5, 8, 0], up: '-z', material: 'concrete' }
    const s = new Sandbox([FLOOR, ramp], vec3(0, 0, 5))
    s.run(120, FORWARD)
    expect(s.state.grounded).toBe(true)
    expect(s.state.position.y).toBeGreaterThan(1)
    s.step({ ...FORWARD, jump: true })
    expect(s.state.velocity.y).toBeGreaterThan(DEFAULT_MOVEMENT.jumpVelocity + 2)
  })

  it('reports landing speed and jump distance', () => {
    const s = new Sandbox([FLOOR])
    s.run(120, FORWARD)
    const stats = new MovementStatistics()
    let landing = 0
    for (let i = 0; i < 100; i++) {
      const before = { ...s.state.position }
      const events = s.step({ ...FORWARD, jump: i === 0 })
      stats.record(s.state, events, before)
      landing = Math.max(landing, events.landingSpeed)
    }
    expect(landing).toBeCloseTo(DEFAULT_MOVEMENT.jumpVelocity, 0)
    expect(stats.jumpCount).toBe(1)
    expect(stats.lastJumpDistance).toBeGreaterThan(5)
    expect(stats.lastJumpDistance).toBeLessThan(6.5)
  })
})

describe('collision', () => {
  it('slides along a wall keeping the parallel speed', () => {
    const s = new Sandbox([FLOOR, box([2, 0, -500], [3, 99, 500])], vec3(0, 50, 0))
    s.state.velocity.x = 10
    s.state.velocity.z = -10
    s.run(120)
    expect(s.state.velocity.z).toBeCloseTo(-10, 2)
    expect(Math.abs(s.state.velocity.x)).toBeLessThan(0.05)
    expect(s.state.position.x).toBeLessThanOrEqual(2 - DEFAULT_MOVEMENT.radius)
  })

  it('does not tunnel through thin walls at extreme speed', () => {
    const s = new Sandbox([FLOOR, box([-50, 0, -10.1], [50, 5, -10])])
    s.state.velocity.z = -400
    s.run(30, FORWARD)
    expect(s.state.position.z).toBeGreaterThan(-10)
  })

  it('stays put in a sharp corner', () => {
    const s = new Sandbox([FLOOR, box([-50, 0, -4], [50, 5, -3]), box([1, 0, -50], [2, 5, 50])])
    s.run(240, { ...IDLE, forward: 1, right: 1 })
    const before = { ...s.state.position }
    s.run(240, { ...IDLE, forward: 1, right: 1 })
    expect(s.state.position.x).toBeCloseTo(before.x, 3)
    expect(s.state.position.z).toBeCloseTo(before.z, 3)
    expect(s.world.overlapsCapsule(s.state.position)).toBe(false)
  })

  it('crosses seams between floor tiles without bumps', () => {
    const tiles = Array.from({ length: 40 }, (_, i) => box([-2, -1, -i - 1], [2, 0, -i]))
    const s = new Sandbox(tiles, vec3(0, 0, -0.5))
    s.run(60, FORWARD)
    const minimum = Math.min(
      ...Array.from({ length: 200 }, () => {
        s.step(FORWARD)
        return s.state.grounded ? s.speed : 0
      }),
    )
    expect(minimum).toBeCloseTo(BASE, 1)
  })

  it.each([0.1, 0.2, 0.34])('climbs a %s m step, even from standstill against it', (height) => {
    const s = new Sandbox([FLOOR, box([-5, 0, -50], [5, height, -1])], vec3(0, 0, -0.6))
    s.run(120, FORWARD)
    expect(s.state.position.y).toBeCloseTo(height, 1)
    expect(s.state.position.z).toBeLessThan(-3)
    expect(s.state.grounded).toBe(true)
  })

  it('does not climb obstacles above the step height', () => {
    const s = new Sandbox([FLOOR, box([-5, 0, -50], [5, 0.45, -1])])
    s.run(120, FORWARD)
    expect(s.state.position.z).toBeGreaterThan(-1)
  })

  it('climbs a real staircase and keeps contact on the way down', () => {
    const stairs = Array.from({ length: 12 }, (_, i) => box([-3, 0, -50], [3, 0.25 * (i + 1), -4 - i * 0.4]))
    const s = new Sandbox([FLOOR, ...stairs])
    s.run(180, FORWARD)
    expect(s.state.position.y).toBeCloseTo(3, 1)
    let airborne = 0
    s.run(150, () => {
      if (!s.state.grounded) airborne++
      return { ...IDLE, forward: -1 }
    })
    expect(s.state.position.y).toBeCloseTo(0, 1)
    expect(airborne).toBeLessThan(20)
  })

  it('walks up walkable slopes at full speed and slides off steep ones', () => {
    const slope = (rise: number): Brush => ({
      type: 'ramp',
      min: [-5, 0, -40],
      max: [5, rise, -2],
      up: '-z',
      material: 'concrete',
    })
    const gentle = new Sandbox([FLOOR, slope(20)])
    gentle.run(150, FORWARD)
    expect(gentle.state.position.y).toBeGreaterThan(2)
    expect(Math.hypot(gentle.speed, gentle.state.velocity.y)).toBeCloseTo(BASE, 1)
    gentle.run(120)
    const rest = gentle.state.position.y
    gentle.run(120)
    expect(gentle.state.position.y).toBeCloseTo(rest, 4)

    const steep = new Sandbox([FLOOR, slope(60)])
    steep.run(240, FORWARD)
    expect(steep.state.position.y).toBeLessThan(0.5)
  })

  it('sticks to a descending ramp at base speed but flies off when fast', () => {
    const ramp: Brush = { type: 'ramp', min: [-5, -10, -20], max: [5, 0, 0], up: '+z', material: 'concrete' }
    const deck = box([-5, -10, 0], [5, 0, 60])
    const walker = new Sandbox([deck, ramp], vec3(0, 0, 4))
    let airborne = 0
    walker.run(120, () => {
      if (!walker.state.grounded) airborne++
      return FORWARD
    })
    expect(walker.state.position.y).toBeLessThan(-1)
    expect(airborne).toBeLessThanOrEqual(1)

    const runner = new Sandbox([deck, ramp], vec3(0, 0, 1))
    runner.state.velocity.z = -20
    runner.run(12)
    expect(runner.state.grounded).toBe(false)
  })

  it('is stopped by ceilings', () => {
    const s = new Sandbox([FLOOR, box([-5, 2.2, -5], [5, 3, 5])])
    s.step({ ...IDLE, jump: true })
    s.run(20)
    expect(s.state.position.y + DEFAULT_MOVEMENT.height).toBeLessThanOrEqual(2.2)
    s.run(60)
    expect(s.state.grounded).toBe(true)
  })

  it('recovers from a position inside geometry', () => {
    const s = new Sandbox([FLOOR, box([0, 0, -5], [4, 5, 5])], vec3(0.1, 0, 0))
    expect(s.world.overlapsCapsule(s.state.position)).toBe(false)
  })
})

describe('frame-rate independence', () => {
  it('produces identical results for the same inputs at any rendering frequency', () => {
    const play = (fps: number) => {
      const s = new Sandbox([FLOOR, box([4, 0, -500], [5, 5, 500])])
      let tick = 0
      const total = 1200
      const loop = new FixedStepLoop(TICK_SECONDS, 12, () => {
        if (tick >= total) return
        s.step({
          forward: 1,
          right: Math.floor(tick / 50) % 2 ? 1 : -1,
          jump: tick % 200 > 40,
          yaw: Math.sin(tick / 90),
        })
        tick++
      })
      while (tick < total) loop.advance(1 / fps)
      return s.state
    }
    const reference = play(120)
    for (const fps of [30, 60, 75, 144, 240, 360]) expect(play(fps)).toEqual(reference)
  })

  it('runs the right number of ticks and drops time after a long stall', () => {
    let ticks = 0
    const loop = new FixedStepLoop(1 / 120, 12, () => ticks++)
    for (let i = 0; i < 144; i++) loop.advance(1 / 144)
    expect(ticks).toBeGreaterThanOrEqual(119)
    expect(ticks).toBeLessThanOrEqual(120)
    ticks = 0
    loop.advance(5)
    expect(ticks).toBe(12)
    loop.advance(1 / 120)
    expect(ticks).toBeLessThanOrEqual(13)
  })
})
