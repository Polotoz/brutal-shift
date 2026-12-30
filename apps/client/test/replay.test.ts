import {
  DEFAULT_MOVEMENT,
  encodeEffects,
  initPhysics,
  Level,
  MAPS,
  vec3,
  type PlayerSnapshot,
  type RoomSnapshot,
} from '@brutal-shift/shared'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { readReplay, ReplayError, snapshotOf, type ReplayHeader } from '../src/replay/format.ts'
import { Recorder } from '../src/replay/recorder.ts'
import type { RoomEvent } from '../src/networking/roomView.ts'

const HEADER = {
  mode: 'ffa',
  map: 'sector-09',
  friendlyFire: false,
  respawnDelay: 0.5,
  mutators: ['moonGravity'],
} as const satisfies Omit<ReplayHeader, 'at'>
const FRAMES = 300

const player = (seat: number, changes: Partial<PlayerSnapshot> = {}): PlayerSnapshot => ({
  name: `P${seat}`,
  seat,
  team: 0,
  connected: true,
  operator: 'diver',
  isBot: seat > 0,
  x: seat,
  y: 6.02,
  z: 28,
  velocityX: 1,
  velocityY: 0,
  velocityZ: 0,
  grounded: true,
  yaw: 0.5,
  pitch: -0.25,
  weapon: 0,
  alive: true,
  frags: 0,
  deaths: 0,
  assists: 0,
  captures: 2,
  ping: 12,
  ...changes,
})

const room = (step: number, changes: Partial<RoomSnapshot> = {}): RoomSnapshot => ({
  ...HEADER,
  step,
  phase: 'playing',
  endsAt: 40_000,
  winner: '',
  teamScores: [0, 0],
  flags: [
    { isHome: false, carrier: 1, x: 0, y: 0, z: 0 },
    { isHome: true, carrier: -1, x: 46, y: 1, z: -0.5 },
  ],
  itemsAvailable: [true, false, true],
  spectators: 0,
  // One meter per second, 30 times a second.
  players: new Map([
    ['a', player(0, { x: step / 60 })],
    ['b', player(1)],
  ]),
  ...changes,
})

/** Ten seconds: a shot at 2 s, a kill at 5 s. */
function record(): Uint8Array {
  const recorder = new Recorder()
  recorder.snapshot(room(0, { phase: 'countdown' }))
  for (let i = 1; i <= FRAMES; i++) {
    recorder.snapshot(room(i * 2))
    if (i === 60) {
      const shot = { type: 'shot', seat: 1, weapon: 'riveter', id: 7, position: vec3(1, 7.6, 28) } as const
      recorder.effects(encodeEffects([{ ...shot, yaw: 0, pitch: 0 }]))
    }
    if (i === 151) recorder.flag({ event: 'taken', team: 0, by: 'b' })
    if (i === 150) recorder.kill({ killer: 'a', victim: 'b', weapon: 'riveter' })
  }
  recorder.snapshot(room(FRAMES * 2 + 2, { phase: 'finished' }))
  return recorder.finish(1234)!
}

describe('replay files', () => {
  it('give back what was recorded, and nothing outside of the match', () => {
    const { header, frames } = readReplay(record())
    expect(header).toEqual({ ...HEADER, at: 1234 })
    expect(frames).toHaveLength(FRAMES)
    const shown = snapshotOf(header, frames[89]!)
    const { players, ...rest } = room(180)
    const { players: seen, ...others } = shown
    expect(others).toEqual(rest)
    expect([...seen.keys()]).toEqual(['a', 'b'])
    for (const [id, { x, yaw, pitch, ...same }] of seen) {
      const { x: realX, yaw: realYaw, pitch: realPitch, ...expected } = players.get(id)!
      expect(same).toEqual(expected)
      expect(x).toBeCloseTo(realX, 2)
      expect(yaw).toBeCloseTo(realYaw, 3)
      expect(pitch).toBeCloseTo(realPitch, 3)
    }
    expect(frames[59]!.events).toHaveLength(1)
    expect(frames[149]!.events).toEqual([{ kill: { killer: 'a', victim: 'b', weapon: 'riveter' } }])
    expect(frames[150]!.events).toEqual([{ flag: { event: 'taken', team: 0, by: 'b' } }])
  })

  it('open even when they do not say who looks like what', () => {
    const recorder = new Recorder()
    // As recorded by older versions.
    const players = new Map([0, 1, 2].map((seat) => [`${seat}`, player(seat, { operator: undefined })]))
    for (let i = 0; i < 3; i++) recorder.snapshot(room(100 + i, { players }))
    const { header, frames } = readReplay(recorder.finish(0)!)
    const seen = [...snapshotOf(header, frames[0]!).players.values()].map(({ operator }) => operator)
    expect(seen).toEqual(['foreman', 'diver', 'lampman'])
  })

  it('start again with each match', () => {
    const recorder = new Recorder()
    expect(recorder.finish(0)).toBeNull()
    for (const phase of ['playing', 'overtime', 'finished', 'countdown', 'playing'] as const)
      for (let i = 0; i < 3; i++) recorder.snapshot(room(100 + i, { phase }))
    expect(readReplay(recorder.finish(0)!).frames).toHaveLength(3)
  })

  it('are refused as soon as anything is wrong, and never fail otherwise', () => {
    const file = record()
    expect(() => readReplay(new Uint8Array())).toThrow(ReplayError)
    expect(() => readReplay(new Uint8Array(500))).toThrow(ReplayError)
    expect(() => readReplay(file.subarray(0, file.length - 1))).toThrow(ReplayError)
    // A header with an unknown map.
    const renamed = new TextDecoder('latin1').decode(file).replace('sector-09', 'sector-9x')
    expect(() => readReplay(Uint8Array.from(renamed, (c) => c.charCodeAt(0)))).toThrow(ReplayError)
    let seed = 5
    for (let i = 0; i < 400; i++) {
      const damaged = file.slice()
      for (let n = 0; n < 4; n++) {
        seed = (seed * 16807) % 2147483647
        damaged[seed % 3000] = seed >> 8
      }
      try {
        const { header, frames } = readReplay(damaged)
        for (const frame of frames) snapshotOf(header, frame)
      } catch (error) {
        expect(error).toBeInstanceOf(ReplayError)
      }
    }
  })
})

describe('playing a replay', () => {
  let level: Level
  beforeAll(async () => {
    // Read by the network code when it is loaded.
    vi.stubGlobal('location', new URL('http://localhost/'))
    await initPhysics()
    level = new Level(MAPS['sector-09'], { ...DEFAULT_MOVEMENT })
  })

  const IDLE = {
    forward: 0,
    right: 0,
    jump: false,
    fire: false,
    weapon: null,
    yaw: 0,
    pitch: 0,
  }

  async function open() {
    const { ReplaySession } = await import('../src/replay/replaySession.ts')
    const events: RoomEvent[] = []
    let seeks = 0
    const session = new ReplaySession(readReplay(record()), level, {
      onEvents: (some) => events.push(...some),
      onConnectionChanged: () => undefined,
      onClosed: () => undefined,
      onSeek: () => seeks++,
    })
    const run = (seconds: number, input = IDLE) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) session.advance(1 / 60, input)
    }
    const count = (type: RoomEvent['type']) => events.filter((event) => event.type === type).length
    return { session, run, count, seeks: () => seeks }
  }

  it('follows a player, shows what happened once, and stops at the end', async () => {
    const { session, run, count } = await open()
    expect(session.targetName).toBe('P0')
    run(3)
    // Shown a little late, like in a room.
    expect(session.state.position.x).toBeCloseTo(session.progress.at + 1 / 30 - 0.1, 1)
    expect(session.look?.yaw).toBeCloseTo(0.5, 3)
    expect(session.others().map(({ id }) => id)).toEqual(['b'])
    expect([count('remoteShot'), count('kill')]).toEqual([1, 0])
    run(20)
    expect([count('remoteShot'), count('kill')]).toEqual([1, 1])
    expect(session.progress.at).toBe(session.progress.length)
  })

  it('goes back and forth without repeating what is skipped', async () => {
    const { session, run, count, seeks } = await open()
    session.skip(6)
    expect([count('remoteShot'), count('kill'), seeks()]).toEqual([0, 0, 1])
    run(0.1)
    expect(session.state.position.x).toBeCloseTo(6, 0)
    session.skip(-2)
    run(2)
    expect(count('kill')).toBe(1)
    session.skip(-100)
    expect(session.progress.at).toBe(0)
    session.changePace(1)
    session.changePace(1)
    run(1)
    expect(session.progress.at).toBeCloseTo(4, 1)
  })

  it('changes player with fire, and lets go with jump', async () => {
    const { session, run } = await open()
    run(0.5)
    session.advance(1 / 60, { ...IDLE, fire: true })
    session.advance(1 / 60, { ...IDLE, fire: true })
    expect(session.targetName).toBe('P1')
    session.advance(1 / 60, { ...IDLE, jump: true })
    expect(session.targetName).toBeNull()
    expect(session.look).toBeNull()
    const { z } = session.state.position
    run(0.25, { ...IDLE, forward: 1 })
    expect(session.state.position.z).toBeCloseTo(z - 4, 1)
    run(60, { ...IDLE, forward: 1 })
    expect(session.state.position.z).toBeGreaterThanOrEqual(level.map.bounds.min[2])
  })
})
