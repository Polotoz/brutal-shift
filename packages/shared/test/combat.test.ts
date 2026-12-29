import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  castRayOnBody,
  CombatStatistics,
  collectItem,
  Combat,
  COMBAT,
  createFighter,
  createPlayerState,
  DEFAULT_MOVEMENT,
  distanceToBody,
  initPhysics,
  ITEMS,
  Level,
  neighborWeapon,
  pelletDirections,
  MAPS,
  MODES,
  takeDamage,
  TARGET_HEIGHT,
  TARGET_RADIUS,
  TICK_SECONDS,
  vec3,
  WEAPONS,
  type Brush,
  type CombatEvent,
  type Fighter,
  type ItemSpawn,
  type PlayerCommand,
  type PlayerState,
  type TrainingTarget,
  type Vec3,
  type WeaponId,
} from '../src/index.ts'
import { box, FLOOR, IDLE } from './helpers.ts'

const HOLD: PlayerCommand = { ...IDLE, pitch: 0, fire: false, weapon: null }
const FIRE: PlayerCommand = { ...HOLD, fire: true }
const FIRE_DOWN: PlayerCommand = { ...FIRE, pitch: -Math.PI / 2 }

beforeAll(initPhysics)

/** One armed player in a tiny level. Forward is -Z. */
class Range {
  readonly level: Level
  readonly combat: Combat
  player: PlayerState
  fighter: Fighter = createFighter()

  constructor(targets: TrainingTarget[] = [], brushes: Brush[] = [], items: ItemSpawn[] = []) {
    this.level = new Level(
      {
        ...MAPS['sector-09'],
        bounds: { min: [-200, -50, -200], max: [200, 200, 200] },
        brushes: [FLOOR, ...brushes],
        jumpPads: [],
        teleporters: [],
        killVolumes: [],
        items,
        targets,
      },
      DEFAULT_MOVEMENT,
    )
    this.combat = new Combat(this.level, DEFAULT_MOVEMENT)
    this.player = createPlayerState(vec3(0, 0.01, 0))
    this.run(2)
  }

  hold(weapon: WeaponId): this {
    this.fighter.weapon = weapon
    this.fighter.owned[weapon] = true
    this.fighter.ammo[weapon] = WEAPONS[weapon].ammo.initial
    return this
  }

  run(ticks: number, command: PlayerCommand = HOLD): CombatEvent[] {
    const events: CombatEvent[] = []
    for (let i = 0; i < ticks; i++) {
      this.level.tick(this.player, command, TICK_SECONDS)
      events.push(...this.combat.tick(this.player, this.fighter, command, TICK_SECONDS))
    }
    return events
  }
}

const count = (events: CombatEvent[], type: CombatEvent['type']) =>
  events.filter((e) => e.type === type).length
const dummy = (position: [number, number, number], health = 100): TrainingTarget => ({ position, health })

describe('hit volumes', () => {
  const body = { feet: vec3(0, 0, 0), height: 1.8, radius: 0.4 }

  it('hits the side, the head and the feet, and misses around them', () => {
    expect(castRayOnBody(vec3(0, 1, 5), vec3(0, 0, -1), body)).toBeCloseTo(4.6)
    expect(castRayOnBody(vec3(0, 5, 0), vec3(0, -1, 0), body)).toBeCloseTo(3.2)
    expect(castRayOnBody(vec3(0, -5, 0), vec3(0, 1, 0), body)).toBeCloseTo(5)
    expect(castRayOnBody(vec3(0.41, 1, 5), vec3(0, 0, -1), body)).toBeNull()
    expect(castRayOnBody(vec3(0.39, 1.79, 5), vec3(0, 0, -1), body)).toBeNull()
    expect(castRayOnBody(vec3(0, 1, 5), vec3(0, 0, 1), body)).toBeNull()
    expect(castRayOnBody(vec3(0, 1, 0), vec3(0, 0, 1), body)).toBe(0)
  })

  it('always reports a point on the surface', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    let hits = 0
    for (let i = 0; i < 2000; i++) {
      const origin = vec3(random() * 6 - 3, random() * 6 - 2, 3)
      const aim = vec3(random() - 0.5, random() * 2, random() - 0.5)
      const d = vec3(aim.x - origin.x, aim.y - origin.y, aim.z - origin.z)
      const size = Math.hypot(d.x, d.y, d.z)
      const distance = castRayOnBody(origin, vec3(d.x / size, d.y / size, d.z / size), body)
      if (distance === null) continue
      hits++
      const at = (t: number): Vec3 =>
        vec3(origin.x + (d.x / size) * t, origin.y + (d.y / size) * t, origin.z + (d.z / size) * t)
      expect(distanceToBody(at(distance), body)).toBeCloseTo(0, 6)
      // Nothing was crossed before the reported point.
      for (let k = 0; k < 20; k++) {
        expect(distanceToBody(at((distance * k) / 20), body)).toBeGreaterThan(-1e-9)
      }
    }
    expect(hits).toBeGreaterThan(300)
  })
})

describe('health, armor and items', () => {
  let fighter: Fighter
  beforeEach(() => (fighter = createFighter()))

  it('armor absorbs 66% while there is some left', () => {
    fighter.armor = 100
    expect(takeDamage(fighter, 100)).toEqual({ health: 34, armor: 66 })
    expect(takeDamage(fighter, 100)).toEqual({ health: 66, armor: 34 })
    expect(fighter).toMatchObject({ health: 0, armor: 0 })
  })

  it('only small and overcharge health go above 100', () => {
    expect(collectItem(fighter, ITEMS.healthLarge)).toBe(false)
    expect(collectItem(fighter, ITEMS.healthSmall)).toBe(true)
    expect(collectItem(fighter, ITEMS.overcharge)).toBe(true)
    expect(fighter.health).toBe(200)
    expect(collectItem(fighter, ITEMS.healthSmall)).toBe(false)
    fighter.health = 80
    collectItem(fighter, ITEMS.healthLarge)
    expect(fighter.health).toBe(100)
  })

  it('a new weapon comes loaded, a duplicate only adds ammunition', () => {
    collectItem(fighter, ITEMS.lancerAmmo)
    expect(fighter.owned.lancer).toBe(false)
    expect(fighter.ammo.lancer).toBe(4)
    collectItem(fighter, ITEMS.lancer)
    expect(fighter.owned.lancer).toBe(true)
    expect(fighter.ammo.lancer).toBe(12)
    for (let i = 0; i < 2; i++) expect(collectItem(fighter, ITEMS.lancer)).toBe(true)
    expect(fighter.ammo.lancer).toBe(20)
    expect(collectItem(fighter, ITEMS.lancer)).toBe(false)
  })

  it('cycles through usable weapons in both directions', () => {
    expect(neighborWeapon('riveter', 1, () => true)).toBe('demolisher')
    expect(neighborWeapon('riveter', -1, () => true)).toBe('foundry')
    expect(neighborWeapon('riveter', 1, (id) => id === 'lancer')).toBe('lancer')
    expect(neighborWeapon('riveter', 1, () => false)).toBe('riveter')
  })

  it('collects on contact, once, until the item comes back', () => {
    const range = new Range([], [], [{ item: 'armorShard', position: [0, 0, 0] }])
    expect(range.fighter.armor).toBe(5)
    range.run(ITEMS.armorShard.respawnSeconds * 120 - 10)
    expect(range.fighter.armor).toBe(5)
    expect(count(range.run(20), 'itemReturned')).toBe(1)
    expect(range.fighter.armor).toBe(10)
  })

  it('draws a newly found weapon, unless the player is firing', () => {
    const item: ItemSpawn = { item: 'demolisher', position: [0, 0, 0] }
    const range = new Range([], [], [item])
    expect(range.fighter.weapon).toBe('demolisher')
    const firing = new Range()
    firing.combat.items.push({ spawn: item, respawnIn: 0 })
    firing.run(30, FIRE)
    expect(firing.fighter.owned.demolisher).toBe(true)
    expect(firing.fighter.weapon).toBe('riveter')
  })
})

describe('weapons', () => {
  it.each([
    ['riveter', 12],
    ['demolisher', 2],
    ['lancer', 1],
    ['breacher', 1],
    ['arc9', 25],
    ['foundry', 10],
  ] as const)('%s fires %i times in one second', (weapon, shots) => {
    const range = new Range()
    if (weapon !== 'riveter') range.hold(weapon)
    range.combat.rules.invulnerable = true
    const before = range.fighter.ammo[weapon]
    expect(count(range.run(120, FIRE), 'fired')).toBe(shots)
    expect(range.fighter.ammo[weapon]).toBe(before - shots)
  })

  it('RIVETER destroys a 100 health target in 15 rivets, and it comes back', () => {
    const range = new Range([dummy([0, 0, -20])])
    const events = range.run(180, FIRE)
    const fatal = events.findIndex((e) => e.type === 'targetHit' && e.destroyed)
    expect(count(events.slice(0, fatal), 'fired')).toBe(15)
    expect(count(range.run(COMBAT.targetRespawnSeconds * 120), 'targetReturned')).toBe(1)
    expect(range.combat.targets[0]!.health).toBe(100)
  })

  it('walls stop hitscan shots and report where', () => {
    const range = new Range([dummy([0, 0, -20])], [box([-5, 0, -11], [5, 5, -10])]).hold('lancer')
    const shot = range.run(1, FIRE).find((e) => e.type === 'shot')
    expect(shot?.impacts[0]!.end.z).toBeCloseTo(-10, 3)
    expect(shot?.impacts[0]!.normal?.z).toBeCloseTo(1, 3)
    expect(range.combat.targets[0]!.health).toBe(100)
  })

  it('DEMOLISHER charges fly at 25 m/s and hit for full damage', () => {
    const range = new Range([dummy([0, 0, -20.38], 150), dummy([1.5, 0, -20.38], 150)]).hold('demolisher')
    range.run(1, FIRE)
    expect(range.combat.projectiles).toHaveLength(1)
    const ticks = Array.from({ length: 200 }, () => range.run(1)).findIndex((e) => count(e, 'explosion'))
    expect(ticks / 120).toBeCloseTo(20 / 25, 1)
    expect(range.combat.targets[0]!.health).toBe(50)
    // The neighbor only gets splash damage.
    expect(range.combat.targets[1]!.health).toBeGreaterThan(50)
    expect(range.combat.targets[1]!.health).toBeLessThan(90)
  })

  it('cover blocks explosions', () => {
    const wall = box([-10, 0, -12], [10, 5, -11.5])
    const range = new Range([dummy([0, 0, -12.6])], [wall]).hold('demolisher')
    expect(count([...range.run(1, FIRE), ...range.run(120)], 'explosion')).toBe(1)
    expect(range.combat.targets[0]!.health).toBe(100)
  })

  it('BREACHER fires 12 pellets in a fixed pattern, deadly up close only', () => {
    const near = new Range([dummy([0, 0, -2.4], 1000)]).hold('breacher')
    const events = near.run(1, { ...FIRE, pitch: -0.2 })
    expect(events.find((e) => e.type === 'shot')?.impacts).toHaveLength(12)
    // One hit, however many pellets landed.
    expect(events.filter((e) => e.type === 'targetHit')).toMatchObject([{ damage: 96, weapon: 'breacher' }])
    const far = new Range([dummy([0, 0, -25], 1000)]).hold('breacher')
    far.run(1, FIRE)
    expect(far.combat.targets[0]!.health).toBeGreaterThan(960)
    expect(far.combat.targets[0]!.health).toBeLessThan(1000)

    const spread = Math.cos((4.5 * Math.PI) / 180)
    for (const [yaw, pitch] of [
      [0, 0],
      [2, 1.2],
      [-1, -Math.PI / 2],
    ] as const) {
      const [center, ...others] = pelletDirections(yaw, pitch, 12, 4.5)
      for (const { x, y, z } of others) {
        expect(Math.hypot(x, y, z)).toBeCloseTo(1, 9)
        expect(x * center!.x + y * center!.y + z * center!.z).toBeGreaterThan(spread - 1e-9)
      }
    }
  })

  it('ARC-9 deals 125 damage per second, within its range only', () => {
    const range = new Range([dummy([0, 0, -17], 1000)]).hold('arc9')
    range.run(120, FIRE)
    expect(range.combat.targets[0]!.health).toBe(875)
    const far = new Range([dummy([0, 0, -19], 1000)]).hold('arc9')
    far.run(120, FIRE)
    expect(far.combat.targets[0]!.health).toBe(1000)
  })

  it('FOUNDRY hits for 18, with a small splash', () => {
    const range = new Range([dummy([0, 0, -10], 100), dummy([1.2, 0, -10], 100), dummy([3, 0, -10], 100)])
    range.hold('foundry').run(1, FIRE)
    range.run(60)
    const [direct, near, far] = range.combat.targets.map((t) => t.health)
    expect(direct).toBe(82)
    expect(near).toBeGreaterThan(82)
    expect(near).toBeLessThan(100)
    expect(far).toBe(100)
  })

  it('statistics count shots, hits and damage per weapon', () => {
    const range = new Range([dummy([0, 0, -10], 100), dummy([1.2, 0, -10], 100)]).hold('demolisher')
    const statistics = new CombatStatistics()
    const play = (ticks: number, command: PlayerCommand) => {
      for (let i = 0; i < ticks; i++) statistics.record(range.run(1, command), TICK_SECONDS)
    }
    play(1, FIRE)
    play(119, HOLD)
    const { demolisher } = statistics.weapons
    // Two targets hurt by one explosion: one hit.
    expect(demolisher).toMatchObject({ fired: 1, hits: 1, destroyed: 1 })
    expect(demolisher.damage).toBeGreaterThan(110)
    expect(statistics.destroyed).toBe(1)
    expect(statistics.time).toBeCloseTo(1)
    statistics.reset()
    expect(statistics.weapons.demolisher.fired).toBe(0)
  })

  it('waits for the end of the shot before switching, then for the draw', () => {
    const range = new Range().hold('lancer')
    range.run(1, FIRE)
    const events = range.run(166, { ...FIRE, weapon: 'riveter' })
    expect(events).toEqual([])
    const drawn = range.run(3, FIRE)
    expect(count(drawn, 'switched')).toBe(1)
    expect(count(range.run(34, FIRE), 'fired')).toBe(0)
    expect(count(range.run(3, FIRE), 'fired')).toBe(1)
  })

  it('ignores weapons that were never found', () => {
    const range = new Range()
    range.run(60, { ...HOLD, weapon: 'lancer' })
    expect(range.fighter.weapon).toBe('riveter')
  })

  it('clicks when empty and falls back to a loaded weapon', () => {
    const range = new Range().hold('lancer')
    range.fighter.ammo.lancer = 0
    expect(count(range.run(1, FIRE), 'dry')).toBe(1)
    range.run(60)
    expect(range.fighter.weapon).toBe('riveter')
  })

  it('the full arsenal gives everything and never runs out', () => {
    const range = new Range()
    range.combat.rules.fullArsenal = true
    range.run(60, { ...HOLD, weapon: 'lancer' })
    expect(count(range.run(120 * 14, FIRE), 'fired')).toBe(10)
    range.combat.rules.fullArsenal = false
    range.run(200)
    expect(range.fighter.weapon).toBe('riveter')
  })
})

describe('rocket jumping', () => {
  const peak = (range: Range, ticks: number) => {
    let highest = 0
    for (let i = 0; i < ticks; i++) {
      range.run(1)
      highest = Math.max(highest, range.player.position.y)
    }
    return highest
  }

  it('jumping and firing down reaches the upper floor, costing about a third of the health', () => {
    const range = new Range().hold('demolisher')
    range.run(1, { ...FIRE_DOWN, jump: true })
    expect(peak(range, 200)).toBeGreaterThan(6.3)
    expect(range.fighter.health).toBeGreaterThan(60)
    expect(range.fighter.health).toBeLessThan(75)
  })

  it('goes much lower without jumping, and higher than a plain jump', () => {
    const range = new Range().hold('demolisher')
    range.run(1, FIRE_DOWN)
    const height = peak(range, 200)
    expect(height).toBeGreaterThan(2)
    expect(height).toBeLessThan(5)
  })

  it('an explosion on a wall pushes away from it', () => {
    const range = new Range([], [box([-10, 0, -2], [10, 10, -1])]).hold('demolisher')
    range.run(1, FIRE)
    range.run(10)
    expect(range.player.velocity.z).toBeGreaterThan(4)
  })

  it('kills, unless invulnerable', () => {
    const range = new Range().hold('demolisher')
    range.fighter.health = 10
    expect(range.run(20, FIRE_DOWN).filter((e) => e.type === 'killed')).toEqual([
      { type: 'killed', weapon: 'demolisher' },
    ])
    // The dead neither act nor collect, and only die once.
    range.combat.items.push({ spawn: { item: 'healthLarge', position: [0, 0, 0] }, respawnIn: 0 })
    expect(range.run(200, FIRE)).toEqual([])
    expect(range.fighter.health).toBeLessThanOrEqual(0)
    const safe = new Range().hold('demolisher')
    safe.combat.rules.invulnerable = true
    safe.run(20, FIRE_DOWN)
    expect(safe.fighter.health).toBe(100)
    expect(safe.player.velocity.y).toBeGreaterThan(5)
  })
})

it('training targets have the dimensions of a player', () => {
  expect(TARGET_HEIGHT).toBe(DEFAULT_MOVEMENT.height)
  expect(TARGET_RADIUS).toBeGreaterThanOrEqual(DEFAULT_MOVEMENT.radius)
})

describe('instagib', () => {
  it('gives one weapon without limit and nothing else', () => {
    const range = new Range([], [], [{ item: 'healthSmall', position: [0, 0, 0] }])
    const combat = new Combat(range.level, DEFAULT_MOVEMENT, [], MODES.instagib.arsenal)
    const fighter = combat.createFighter()
    expect(fighter.weapon).toBe('lancer')
    expect(combat.items).toEqual([])
    const events: CombatEvent[] = []
    for (let i = 0; i < 120 * 30; i++)
      events.push(...combat.tick(range.player, fighter, { ...FIRE, weapon: 'riveter' }, TICK_SECONDS))
    expect(count(events, 'fired')).toBeGreaterThan(20)
    expect(events.every((e) => e.type === 'fired' || e.type === 'shot')).toBe(true)
    expect(fighter).toMatchObject({ weapon: 'lancer', ammo: { lancer: WEAPONS.lancer.ammo.initial } })
  })
})
