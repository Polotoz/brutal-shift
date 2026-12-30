import { beforeAll, describe, expect, it } from 'vitest'
import {
  cleanNickname,
  createFighter,
  createPlayerState,
  createRoomCode,
  decodeCommands,
  decodeEffects,
  decodeStatus,
  DEFAULT_MOVEMENT,
  encodeCommands,
  encodeEffects,
  encodeStatus,
  initPhysics,
  Level,
  MAX_COMMANDS_PER_MESSAGE,
  NETWORK,
  parseRoomCode,
  PoseHistory,
  quantizeCommand,
  MAPS,
  ServerClock,
  vec3,
  type Command,
  type Effect,
  type Pose,
} from '../src/index.ts'

const command = (sequence: number, change: Partial<Command> = {}): Command =>
  quantizeCommand({
    sequence,
    forward: 1,
    right: -1,
    jump: true,
    fire: true,
    weapon: 'arc9',
    yaw: 1.234567,
    pitch: -0.5,
    seenAt: 12.3456,
    ...change,
  })

describe('command messages', () => {
  it('survive the trip unchanged', () => {
    const commands = [
      command(7),
      command(8, { forward: -1, right: 1, jump: false }),
      command(9, { forward: 0 }),
    ]
    expect(decodeCommands(encodeCommands(commands, 48.7))).toEqual({ commands, ping: 49 })
  })

  it('are refused when anything is wrong', () => {
    const valid = encodeCommands([command(1)], 0)
    const corrupt = (change: (view: DataView) => void) => {
      const bytes = valid.slice()
      change(new DataView(bytes.buffer))
      return decodeCommands(bytes)
    }
    expect(decodeCommands(new Uint8Array())).toBeNull()
    expect(decodeCommands(valid.slice(0, 4))).toBeNull()
    expect(decodeCommands(valid.slice(0, -1))).toBeNull()
    expect(corrupt((view) => view.setUint8(6, 255))).toBeNull()
    expect(corrupt((view) => view.setUint8(7, 7))).toBeNull()
    expect(corrupt((view) => view.setFloat32(8, NaN))).toBeNull()
    expect(corrupt((view) => view.setFloat32(8, Infinity))).toBeNull()
    expect(corrupt((view) => view.setFloat32(12, 2))).toBeNull()
    expect(corrupt((view) => view.setFloat32(12, NaN))).toBeNull()
    const tooMany = Array.from({ length: MAX_COMMANDS_PER_MESSAGE + 1 }, (_, i) => command(i))
    expect(decodeCommands(encodeCommands(tooMany, 0))).toBeNull()
  })

  it('read opposite keys pressed together as none', () => {
    const bytes = encodeCommands([command(1)], 0)
    bytes[6] = 1 | 2 | 4 | 8
    expect(decodeCommands(bytes)?.commands).toMatchObject([{ forward: 0, right: 0, jump: false }])
  })
})

describe('server messages', () => {
  it('carry the whole situation of a player', () => {
    const fighter = createFighter()
    Object.assign(fighter, {
      health: -12,
      armor: 200,
      weapon: 'lancer',
      nextWeapon: 'riveter',
      cooldown: 0.5,
    })
    Object.assign(fighter.owned, { lancer: true, foundry: true })
    Object.assign(fighter.ammo, { riveter: 200, foundry: 150 })
    const player = createPlayerState(vec3(1.5, -2.5, 3.5))
    Object.assign(player, { velocity: vec3(-8, 0.25, 4), grounded: true, jumpHeld: true, lateJump: 10 })
    const status = { acknowledged: 4_000_000_000, spawns: 3, spawnYaw: 1.5, player, fighter }
    expect(decodeStatus(encodeStatus(status))).toEqual(status)
  })

  it('carry shots and explosions', () => {
    const common = { seat: 11, id: 123_456, position: vec3(1, 2, 3) }
    const effects: Effect[] = [
      { ...common, type: 'shot', weapon: 'foundry', yaw: 1.25, pitch: -0.5 },
      { ...common, type: 'explosion', weapon: 'demolisher', normal: vec3(0, 1, 0) },
      { ...common, type: 'explosion', weapon: 'foundry', normal: null },
    ]
    expect(decodeEffects(encodeEffects(effects))).toEqual(effects)
  })
})

describe('text typed by players', () => {
  it('room codes are recognized whatever their case', () => {
    const code = createRoomCode((below) => below - 1)
    expect(parseRoomCode(` ${code.toLowerCase()} `)).toBe(code)
    for (const wrong of ['', 'ABCD', 'ABCDEF', 'ABCD0', 'AB/CD', 'ABCDİ'])
      expect(parseRoomCode(wrong)).toBeNull()
  })

  it('nicknames are always displayable', () => {
    expect(cleanNickname('  KRONOS ')).toBe('KRONOS')
    expect(cleanNickname('A\u202eB\u200b\n\u0000C')).toBe('ABC')
    expect(cleanNickname('x'.repeat(500))).toHaveLength(16)
    for (const empty of ['', ' \u200b ', 42, null, undefined, {}])
      expect(cleanNickname(empty)).toBe('OPERATOR')
  })
})

describe('other players', () => {
  const pose = (x: number, yaw = 0): Pose => ({
    position: vec3(x),
    velocity: vec3(10),
    yaw,
    pitch: 0,
    grounded: true,
  })

  it('move evenly between two snapshots and turn the short way', () => {
    const history = new PoseHistory()
    expect(history.at(0)).toBeNull()
    history.push(1, pose(0, 3.1))
    history.push(1.1, pose(1, -3.1))
    expect(history.at(1.025)!.position.x).toBeCloseTo(0.25)
    expect(Math.cos(history.at(1.05)!.yaw)).toBeCloseTo(-1)
    expect(history.at(0.5)!.position.x).toBe(0)
  })

  it('carry on for a limited time without news', () => {
    const history = new PoseHistory()
    history.push(1, pose(0))
    expect(history.at(1.05)!.position.x).toBeCloseTo(0.5)
    expect(history.at(9)!.position.x).toBeCloseTo(10 * NETWORK.maxExtrapolation)
  })

  it('never slide across the arena after a teleporter', () => {
    const history = new PoseHistory()
    history.push(1, pose(0))
    history.push(1.1, pose(40))
    expect(history.at(1.09)!.position.x).toBe(0)
    expect(history.at(1.1)!.position.x).toBe(40)
  })

  it('follow a steady clock in spite of jitter', () => {
    const clock = new ServerClock()
    let seed = 1
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const estimates: number[] = []
    for (let i = 0; i < 600; i++) {
      const sent = i / NETWORK.snapshotRate
      // 60 ms of latency plus up to 40 ms of jitter, on a client clock 1000 s ahead.
      clock.receive(sent, 1000 + sent + 0.06 + random() * 0.04)
      if (i > 100) estimates.push(clock.at(1000 + sent)! - sent)
    }
    expect(Math.max(...estimates) - Math.min(...estimates)).toBeLessThan(0.004)
    expect(estimates[0]).toBeCloseTo(-0.06, 2)
  })
})

describe('level', () => {
  beforeAll(initPhysics)

  it('keeps nothing between ticks: rooms can share it', () => {
    const run = (level: Level, disturb: boolean) => {
      const state = level.spawn(MAPS['sector-09'].spawns[0]!)
      const other = createPlayerState(vec3(8, 0.02, 8))
      for (let i = 0; i < 600; i++) {
        level.tick(state, command(i, { right: 0, yaw: i / 200 }), 1 / 120)
        if (disturb) level.tick(other, command(i, { yaw: -i / 90 }), 1 / 120)
      }
      return state
    }
    const level = new Level(MAPS['sector-09'], { ...DEFAULT_MOVEMENT })
    expect(run(level, true)).toEqual(run(level, false))
  })
})
