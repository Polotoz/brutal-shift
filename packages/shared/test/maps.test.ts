import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  buildMapSurfaces,
  Combat,
  cross,
  createFighter,
  createPlayerState,
  DEFAULT_MOVEMENT,
  initPhysics,
  isFiniteVec3,
  length,
  Level,
  lightingFingerprint,
  MAP_IDS,
  MAPS,
  MODES,
  splitByVolumes,
  subtract,
  targetPosition,
  TICK_SECONDS,
  vec3,
  WEAPON_IDS,
  type MapId,
  type PlayerCommand,
  type PlayerState,
  type Surface,
  type TickEvents,
  type Vec3,
} from '../src/index.ts'
import { FORWARD, IDLE } from './helpers.ts'

const levels = {} as Record<MapId, Level>
beforeAll(async () => {
  await initPhysics()
  for (const id of MAP_IDS) levels[id] = new Level(MAPS[id], { ...DEFAULT_MOVEMENT })
})

function createRandom(seed: number): () => number {
  let state = seed
  return () => (state = (state * 16807) % 2147483647) / 2147483647
}

/** Rules every map must follow. */
describe.each(MAP_IDS)('%s', (id) => {
  const map = MAPS[id]
  const run = (state: PlayerState, ticks: number, input = IDLE): TickEvents[] =>
    Array.from({ length: ticks }, () => levels[id].tick(state, input, TICK_SECONDS))
  const floorBelow = (p: Vec3) =>
    levels[id].world.castRay(vec3(p.x, p.y + 0.5, p.z), vec3(0, -1, 0), 2)?.distance
  /** Only kill volumes may kill: anything else means the player escaped through a wall. */
  const expectKilledByThePit = ({ position: { x, y, z } }: PlayerState) => {
    const inside = map.killVolumes.some(
      ({ min, max }) => x > min[0] && x < max[0] && y < max[1] && z > min[2] && z < max[2],
    )
    expect(inside, `left the map at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`).toBe(true)
  }

  it.runIf(map.flags)('has both flags on a floor, and no pit where they could be lost', () => {
    expect(map.killVolumes).toEqual([])
    for (const position of map.flags!) {
      expect(floorBelow(vec3(...position))).toBeCloseTo(0.5, 2)
      expect(levels[id].world.overlapsCapsule(vec3(position[0], position[1] + 0.02, position[2]))).toBe(false)
    }
  })

  it('is registered under its own name', () => {
    expect(map.id).toBe(id)
  })

  it.each(map.spawns)('spawn $position is free, on the ground and has room ahead', (spawn) => {
    const state = levels[id].spawn(spawn)
    expect(state.position.x).toBeCloseTo(spawn.position[0], 2)
    expect(state.position.y).toBeCloseTo(spawn.position[1], 1)
    expect(state.position.z).toBeCloseTo(spawn.position[2], 2)
    run(state, 5)
    expect(state.grounded).toBe(true)
    run(state, 24, { ...FORWARD, yaw: (spawn.yaw * Math.PI) / 180 })
    expect(
      Math.hypot(state.position.x - spawn.position[0], state.position.z - spawn.position[2]),
    ).toBeGreaterThan(1)
  })

  it.each(map.jumpPads)('jump pad $id lands on its target without steering', (pad) => {
    const [x, y, z] = pad.position
    // Launches from half a meter aside must not brush against anything either. Two pads of SECTOR 09
    // stand too close to a wall for that.
    const aside =
      id === 'sector-09'
        ? []
        : ([
            [0.5, 0],
            [-0.5, 0],
            [0, 0.5],
            [0, -0.5],
          ] as const)
    for (const [dx, dz] of [[0, 0] as const, ...aside]) {
      const state = createPlayerState(vec3(x + dx, y + 0.02, z + dz))
      expect(run(state, 1)[0]!.jumpPad).toBe(pad.id)
      let ticks = 0
      do run(state, 1)
      while (!state.grounded && ticks++ < 600)
      expect(Math.abs(state.position.x - dx - pad.target[0])).toBeLessThan(0.55)
      expect(state.position.y).toBeCloseTo(pad.target[1], 0)
      expect(Math.abs(state.position.z - dz - pad.target[2])).toBeLessThan(0.55)
    }
  })

  it.each(map.teleporters)('teleporter $id leads to a free place', ({ id: name, trigger, destination }) => {
    const middle = (axis: 0 | 2) => (trigger.min[axis] + trigger.max[axis]) / 2
    const state = createPlayerState(vec3(middle(0), trigger.min[1] + 0.02, middle(2)))
    expect(run(state, 1)[0]!.teleport?.id).toBe(name)
    expect(levels[id].world.overlapsCapsule(vec3(...destination.position))).toBe(false)
    run(state, 24)
    const [x, , z] = destination.position
    expect(Math.hypot(state.position.x - x, state.position.z - z)).toBeGreaterThan(0.5)
  })

  it.each(map.items)('$item at $position lies on a floor a player can stand on', ({ position }) => {
    const [x, y, z] = position
    expect(floorBelow(vec3(x, y, z))).toBeCloseTo(0.5, 2)
    expect(levels[id].world.overlapsCapsule(vec3(x, y + 0.02, z))).toBe(false)
  })

  it.each(map.targets)('target at $position never touches the walls nor leaves the floor', (target) => {
    for (let i = 0; i <= 40; i++) {
      const feet = targetPosition(target, ((target.period ?? 0) * i) / 80)
      expect(floorBelow(feet)).toBeCloseTo(0.5, 2)
      expect(levels[id].world.overlapsCapsule(vec3(feet.x, feet.y + 0.07, feet.z))).toBe(false)
    }
  })

  it('the menu camera never goes through a wall', () => {
    map.menuCamera.forEach(({ position }, i) => {
      const from = vec3(...position)
      const to = vec3(...map.menuCamera[(i + 1) % map.menuCamera.length]!.position)
      const path = vec3(to.x - from.x, to.y - from.y, to.z - from.z)
      const distance = Math.hypot(path.x, path.y, path.z)
      const direction = vec3(path.x / distance, path.y / distance, path.z / distance)
      expect(levels[id].world.castRay(from, direction, distance)).toBeNull()
    })
  })

  it('never lets a player get stuck, leave the map or overlap geometry under random inputs', () => {
    const random = createRandom(42)
    for (const spawn of map.spawns) {
      const state = levels[id].spawn(spawn)
      let input = FORWARD
      for (let tick = 0; tick < 3000; tick++) {
        if (tick % 40 === 0) {
          input = {
            forward: random() < 0.8 ? 1 : -1,
            right: Math.round(random() * 2 - 1),
            jump: random() < 0.7,
            yaw: random() * Math.PI * 2,
          }
          if (random() < 0.1) state.velocity.x += 30
        }
        const { died } = levels[id].tick(state, input, TICK_SECONDS)
        expect(isFiniteVec3(state.position)).toBe(true)
        if (died) {
          expectKilledByThePit(state)
          Object.assign(state, levels[id].spawn(spawn))
        }
        if (tick % 10 === 0) expect(levels[id].world.overlapsCapsule(state.position)).toBe(false)
      }
    }
  })

  it('never lets explosions push a player through walls', () => {
    const random = createRandom(99)
    const combat = new Combat(levels[id], DEFAULT_MOVEMENT)
    Object.assign(combat.rules, { fullArsenal: true, invulnerable: true })
    let explosions = 0
    for (const spawn of map.spawns) {
      const player = levels[id].spawn(spawn)
      const fighter = createFighter()
      let command: PlayerCommand = { ...IDLE, pitch: 0, fire: true, weapon: 'demolisher' }
      for (let tick = 0; tick < 3000; tick++) {
        if (tick % 50 === 0) {
          command = {
            forward: Math.round(random() * 2 - 1),
            right: Math.round(random() * 2 - 1),
            jump: random() < 0.7,
            yaw: random() * Math.PI * 2,
            pitch: -random() * 1.5,
            fire: true,
            weapon: random() < 0.8 ? 'demolisher' : WEAPON_IDS[Math.floor(random() * WEAPON_IDS.length)]!,
          }
        }
        const { died } = levels[id].tick(player, command, TICK_SECONDS)
        if (died) {
          expectKilledByThePit(player)
          Object.assign(player, levels[id].spawn(spawn))
        }
        explosions += combat
          .tick(player, fighter, command, TICK_SECONDS)
          .filter(({ type }) => type === 'explosion').length
        if (tick % 10 === 0) expect(levels[id].world.overlapsCapsule(player.position)).toBe(false)
      }
    }
    expect(explosions).toBeGreaterThan(200)
  })

  it('has an up-to-date lightmap (run `pnpm bake` otherwise)', () => {
    const file = new URL(`../../../apps/client/public/assets/maps/${id}.json`, import.meta.url)
    const baked = JSON.parse(readFileSync(file, 'utf8')) as { fingerprint: string }
    expect(baked.fingerprint).toBe(lightingFingerprint(map))
  })

  it.each(map.rooms ?? [])('has an up-to-date $id (see docs/VISUAL_PIPELINE.md otherwise)', (room) => {
    const file = new URL(`../../../apps/client/public/assets/rooms/${room.id}.json`, import.meta.url)
    const built = JSON.parse(readFileSync(file, 'utf8')) as { fingerprint: string }
    expect(built.fingerprint).toBe(lightingFingerprint(map))
  })
})

/** Slopes that must lead somewhere by just walking. */
interface Slope {
  id: MapId
  name: string
  from: [number, number, number]
  /** Degrees. */
  yaw: number
  height: number
}
const slopes: Slope[] = [
  { id: 'silo-12', name: 'shaft stairs', from: [-18.2, 0.1, -1.5], yaw: 0, height: 5 },
  { id: 'silo-12', name: 'gantry stairs', from: [-19, 5.1, 18.2], yaw: -90, height: 10 },
  { id: 'silo-12', name: 'gantry stairs, turned', from: [19.6, 5.1, -18.2], yaw: 90, height: 10 },
  { id: 'silo-12', name: 'trench ramp', from: [-9, -3.9, 0], yaw: 90, height: 0 },
  { id: 'drydock-31', name: 'dock ramp', from: [-18, -5.9, 7.8], yaw: 90, height: 0 },
  { id: 'drydock-31', name: 'dock stairs', from: [-23, -5.9, -7.8], yaw: -90, height: 0 },
  { id: 'drydock-31', name: 'quay stairs', from: [6, 0.1, -19.6], yaw: -90, height: 6 },
  { id: 'drydock-31', name: 'yard stairs', from: [-39.7, 0.1, 1], yaw: 0, height: 6 },
  { id: 'drydock-31', name: 'yard ramp', from: [-39.7, 0.1, -1], yaw: 180, height: 6 },
  { id: 'terminal-47', name: 'vault stairs', from: [-35.5, 0.1, -22.2], yaw: 90, height: 5 },
  { id: 'terminal-47', name: 'gallery stairs', from: [30, 0.1, 17.2], yaw: 90, height: 5 },
  { id: 'terminal-47', name: 'tunnel stairs', from: [-31, -4.9, 18], yaw: 90, height: 0 },
  { id: 'terminal-47', name: 'flag ramp', from: [-38, 0.1, 0], yaw: 90, height: 1 },
  { id: 'drydock-31', name: 'gangway', from: [-5.7, 0.1, -11], yaw: 180, height: 1.6 },
  { id: 'exhaust-88', name: 'dock stairs', from: [-30.2, 0.1, 10], yaw: 0, height: 6 },
  { id: 'exhaust-88', name: 'post ramp', from: [0, 0.1, -7.6], yaw: 0, height: 3 },
  { id: 'exhaust-88', name: 'post stairs', from: [8.3, 3.1, -16], yaw: 0, height: 9 },
  { id: 'exhaust-88', name: 'corner ramp', from: [-30, 0.1, -11], yaw: 0, height: 3 },
  { id: 'cistern-26', name: 'gallery stairs', from: [17.7, 0.1, 7], yaw: 0, height: 5 },
  { id: 'cistern-26', name: 'gallery stairs, turned', from: [-17.7, 0.1, -7], yaw: 180, height: 5 },
  { id: 'cistern-26', name: 'basin ramp', from: [3, -3.9, 0], yaw: -90, height: 0 },
  { id: 'crusher-63', name: 'conveyor', from: [-24, 1.3, 5.8], yaw: -90, height: 7 },
  { id: 'crusher-63', name: 'trench ramp', from: [-8, -3.9, 2.4], yaw: 90, height: 0 },
  { id: 'crusher-63', name: 'base ramp', from: [-19, 0.1, 16.5], yaw: 90, height: 4 },
  { id: 'crusher-63', name: 'base stairs', from: [-41.5, 0.1, 1], yaw: 180, height: 4 },
  { id: 'crusher-63', name: 'gallery stairs', from: [-35, 4.1, 26], yaw: -90, height: 7 },
  { id: 'crusher-63', name: 'yard stairs', from: [35, 0.1, 26], yaw: 90, height: 7 },
]
it.each(slopes)('$id: $name is climbable by just walking', ({ id, from, yaw, height }) => {
  const state = createPlayerState(vec3(...from))
  let highest = -Infinity
  for (let i = 0; i < 300; i++) {
    levels[id].tick(state, { ...FORWARD, yaw: (yaw * Math.PI) / 180 }, TICK_SECONDS)
    if (state.grounded) highest = Math.max(highest, state.position.y)
  }
  expect(highest).toBeCloseTo(height, 1)
})

it('a running jump crosses the cut hull, running alone does not', () => {
  const cross = (jumpAt: number) => {
    const state = createPlayerState(vec3(-7, 1.62, 1.6))
    for (let i = 0; i < 260 && state.position.x < 3.5; i++) {
      const jump = state.position.x > jumpAt
      levels['drydock-31'].tick(state, { ...FORWARD, yaw: -Math.PI / 2, jump }, TICK_SECONDS)
    }
    return state.position.y
  }
  expect(cross(-2.8)).toBeGreaterThan(1.5)
  expect(cross(99)).toBeLessThan(0)
})

it('open matches have enough spawn points for everyone', () => {
  for (const { maps, maxPlayers } of Object.values(MODES))
    for (const id of maps) expect(MAPS[id].spawns.length, id).toBeGreaterThanOrEqual(Math.min(maxPlayers, 9))
})

describe('splitting a map around a modelled room', () => {
  const map = MAPS['sector-09']
  const { surfaces } = buildMapSurfaces(map)
  const volumes = map.rooms!.flatMap((room) => room.volumes)
  const { inside, outside } = splitByVolumes(surfaces, volumes)
  const area = (list: Surface[]) =>
    list.reduce((sum, { vertices: [first, ...rest] }) => {
      for (let i = 0; i + 1 < rest.length; i++)
        sum += length(cross(subtract(rest[i]!, first!), subtract(rest[i + 1]!, first!))) / 2
      return sum
    }, 0)

  it('loses and duplicates nothing', () => {
    expect(inside.length).toBeGreaterThan(1000)
    expect(area(inside) + area(outside)).toBeCloseTo(area(surfaces), 1)
  })

  it('keeps every piece on its side', () => {
    const isIn = (p: Vec3, margin: number) =>
      volumes.some(({ min, max }) =>
        [p.x, p.y, p.z].every((v, i) => v > min[i]! + margin && v < max[i]! - margin),
      )
    for (const { decal, vertices } of inside)
      if (decal < 0) expect(vertices.every((p) => isIn(p, -1e-3))).toBe(true)
    for (const { decal, vertices } of outside)
      if (decal < 0) expect(vertices.some((p) => isIn(p, 1e-3))).toBe(false)
  })
})
