import { createWeaponRecords, type MatchReport } from '@brutal-shift/shared'
import { describe, expect, it } from 'vitest'
import { addMatch, createCareer, sanitizeCareer } from '../src/statistics/career.ts'

const report = (changes: Partial<MatchReport> = {}): MatchReport => ({
  mode: 'ffa',
  map: 'sector-09',
  won: true,
  rank: 1,
  players: 4,
  bots: 2,
  seconds: 300,
  frags: 30,
  deaths: 12,
  assists: 3,
  captures: 1,
  weapons: { ...createWeaponRecords(), lancer: { fired: 10, hits: 6, damage: 540, destroyed: 5 } },
  ...changes,
})

describe('career', () => {
  it('adds matches up and keeps the last ones first', () => {
    const career = addMatch(addMatch(createCareer(), report(), 1), report({ won: false, frags: 5 }), 2)
    expect(career).toMatchObject({
      matches: 2,
      wins: 1,
      frags: 35,
      deaths: 24,
      assists: 6,
      captures: 2,
      seconds: 600,
    })
    expect(career.weapons.lancer).toEqual({ fired: 20, hits: 12, damage: 1080, destroyed: 10 })
    expect(career.history.map(({ at }) => at)).toEqual([2, 1])
  })

  it('forgets old matches but not their results', () => {
    let career = createCareer()
    for (let i = 0; i < 40; i++) career = addMatch(career, report(), i)
    expect(career.history).toHaveLength(30)
    expect(career.matches).toBe(40)
  })

  it('survives being stored', () => {
    const career = addMatch(createCareer(), report(), 5)
    expect(sanitizeCareer(JSON.parse(JSON.stringify(career)))).toEqual(career)
  })

  it.each([
    null,
    'x',
    [],
    { matches: 'many', history: {}, weapons: null },
    { history: [null, { mode: 'x' }] },
  ])('starts again from %j', (stored) => {
    expect(sanitizeCareer(stored)).toEqual(createCareer())
  })
})
