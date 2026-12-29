import { describe, expect, it } from 'vitest'
import {
  arsenalOf,
  DEFAULT_MOVEMENT,
  defaultRules,
  ladderWeapon,
  mapsFor,
  MODE_IDS,
  MODES,
  movementOf,
  MUTATOR_IDS,
  parseMode,
  parseRules,
  respawnRule,
  WEAPON_IDS,
} from '../src/index.ts'

const RULES = defaultRules('tdm', 'drydock-31')

describe('rules sent by a client', () => {
  it('accepts the usual rules of every mode in every map made for it', () => {
    for (const mode of MODE_IDS) {
      expect(mapsFor(mode)).toEqual(expect.arrayContaining([...MODES[mode].maps]))
      for (const map of mapsFor(mode))
        expect(parseRules(defaultRules(mode, map))).toEqual(defaultRules(mode, map))
    }
    expect(parseRules(defaultRules('ctf', 'sector-09'))).toBeNull()
  })

  it('keeps nothing else', () => {
    expect(parseRules({ ...RULES, levels: 1 })).toEqual(RULES)
  })

  it.each([
    null,
    'tdm',
    {},
    { ...RULES, mode: 'constructor' },
    { ...RULES, map: '../sector-09' },
    { ...RULES, maxPlayers: 13 },
    { ...RULES, maxPlayers: 1 },
    { ...RULES, maxPlayers: 2.5 },
    { ...RULES, maxPlayers: '4' },
    { ...RULES, mode: 'duel', maxPlayers: 4 },
    { ...RULES, friendlyFire: 1 },
    { ...RULES, respawnDelay: 0 },
    { ...RULES, respawnDelay: NaN },
    { ...RULES, bots: -1 },
    { ...RULES, bots: 1.5 },
    { ...RULES, bots: '3' },
    { ...RULES, bots: 12 },
    { ...RULES, maxPlayers: 4, bots: 4 },
    { ...RULES, botSkill: 'toString' },
    { ...RULES, mutators: 'moonGravity' },
    { ...RULES, mutators: ['toString'] },
    { ...RULES, mutators: ['moonGravity', 'moonGravity'] },
    { ...RULES, mutators: [['moonGravity']] },
  ])('refuses %j', (rules) => {
    expect(parseRules(rules)).toBeNull()
  })

  it('refuses unknown modes', () => {
    expect(parseMode('duel')).toBe('duel')
    for (const mode of ['', 'toString', undefined, ['duel']]) expect(parseMode(mode)).toBeNull()
  })

  it('never brings someone back before the delay', () => {
    expect(respawnRule({ ...RULES, respawnDelay: 0.5 })).toEqual({ earliest: 0.5, automatic: 3 })
    const slow = respawnRule({ ...defaultRules('instagib', 'silo-12'), respawnDelay: 3 })
    expect(slow).toEqual({ earliest: 3, automatic: 3 })
  })
})

describe('mutators', () => {
  it('may all go together', () => {
    const rules = { ...RULES, mutators: MUTATOR_IDS }
    expect(parseRules(rules)).toEqual(rules)
    expect(arsenalOf(rules).unlimitedAmmo).toBe(true)
    expect(arsenalOf(RULES).unlimitedAmmo).toBe(false)
  })

  it('only change the movement they name', () => {
    expect(movementOf([])).toEqual(DEFAULT_MOVEMENT)
    expect(movementOf(['endlessAmmo'])).toEqual(DEFAULT_MOVEMENT)
    const { gravity, groundSpeed, ...others } = movementOf(['moonGravity', 'doubleSpeed'])
    expect(gravity).toBeLessThan(DEFAULT_MOVEMENT.gravity / 2)
    expect(groundSpeed).toBe(DEFAULT_MOVEMENT.groundSpeed * 2)
    expect(DEFAULT_MOVEMENT).toMatchObject(others)
  })
})

describe('gun game', () => {
  it('asks for every weapon, as many times each', () => {
    const { ladder, scoreLimit } = MODES.gungame
    expect([...ladder!].sort()).toEqual([...WEAPON_IDS].sort())
    expect(scoreLimit! % ladder!.length).toBe(0)
  })

  it('goes down with the score, never below the first weapon', () => {
    const weapons = [-1, 0, 1, 6].map((frags) => ladderWeapon(MODES.gungame, frags))
    expect(weapons).toEqual(['riveter', 'riveter', 'breacher', 'riveter'])
    expect(ladderWeapon(MODES.ffa, 3)).toBeNull()
  })
})
