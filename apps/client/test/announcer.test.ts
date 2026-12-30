import type { MatchPhase, Team } from '@brutal-shift/shared'
import { beforeEach, expect, test } from 'vitest'
import { Announcer } from '../src/core/announcer.ts'

const line = (id: string, frags: number) => ({
  ...{ id, frags, name: id, seat: 0, team: null, connected: true, isBot: false },
  ...{ deaths: 0, assists: 0, captures: 0, ping: 0, isSelf: id === 'me' },
})
const room = {
  match: { phase: 'playing' as MatchPhase, timeLeft: 300 as number | null, winner: '' },
  scores: [line('me', 0), line('rival', 0)],
  teamScores: null as readonly [number, number] | null,
  ownTeam: null as Team | null,
  mode: { flags: false },
  self: 'me',
  // Needs its room, like the real one.
  isSelf(id: string) {
    return id === this.self
  },
}
let announcer: Announcer
beforeEach(() => {
  announcer = new Announcer()
  Object.assign(room, { teamScores: null, ownTeam: null, scores: [line('me', 0), line('rival', 0)] })
  room.match = { phase: 'playing', timeLeft: 300, winner: '' }
})
const kill = (killer = 'me', victim = 'rival') => announcer.kill({ killer, victim }, room)?.text

test('frags close to each other make a series', () => {
  expect(kill()).toBe('FIRST SPARK')
  expect(kill()).toBe('DOUBLE SHIFT')
  expect(kill()).toBe('TRIPLE SHIFT')
  expect(kill()).toBe('OVERDRIVE')
  announcer.update(4, room)
  // The fifth in the same life.
  expect(kill()).toBe('RED HOT')
  announcer.update(4, room)
  expect(kill()).toBeUndefined()
})

test('nobody is first in a match that started long ago', () => {
  room.scores = [line('me', 1), line('rival', 6)]
  expect(kill()).toBeUndefined()
})

test('dying ends every series, and only the first frag of the match is the first', () => {
  expect(kill('rival', 'me')).toBeUndefined()
  expect(kill()).toBeUndefined()
  expect(kill('me', 'me')).toBeUndefined()
  for (let i = 0; i < 4; i++) {
    announcer.update(4, room)
    expect(kill()).toBeUndefined()
  }
  announcer.update(4, room)
  expect(kill()).toBe('RED HOT')
})

test('the lead changes once, not at every tie', () => {
  const at = (me: number, rival: number) => {
    room.scores = [line('me', me), line('rival', rival)]
    return announcer.update(1, room)?.text
  }
  expect(at(0, 0)).toBeUndefined()
  // Nobody loses what they never had.
  expect(at(0, 1)).toBeUndefined()
  expect(at(1, 1)).toBeUndefined()
  expect(at(2, 1)).toBe('YOU TOOK THE LEAD')
  expect(at(2, 2)).toBeUndefined()
  expect(at(3, 2)).toBeUndefined()
  expect(at(3, 4)).toBe('YOU LOST THE LEAD')
  Object.assign(room, { teamScores: [1, 5], ownTeam: 1 })
  expect(announcer.update(1, room)?.text).toBe('YOUR TEAM TOOK THE LEAD')
})

test('the last seconds are heard one by one', () => {
  room.match = { phase: 'countdown', timeLeft: 3.4, winner: '' }
  let ticks = 0
  for (; room.match.timeLeft! > 0; room.match.timeLeft! -= 0.1)
    if (announcer.update(0.1, room)?.sound === 'tick') ticks++
  expect(ticks).toBe(3)
})

test('the end depends on the side', () => {
  room.match.winner = 'me'
  expect(announcer.phase('finished', room)?.sound).toBe('victory')
  Object.assign(room, { teamScores: [3, 1], ownTeam: 1 })
  room.match.winner = '0'
  expect(announcer.phase('finished', room)?.sound).toBe('defeat')
  room.scores = [line('rival', 3)]
  expect(announcer.phase('finished', room)?.sound).toBe('horn')
})
