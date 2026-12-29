import {
  createWeaponRecords,
  MAP_IDS,
  parseMode,
  WEAPON_IDS,
  type MatchReport,
  type WeaponRecords,
} from '@brutal-shift/shared'
import { reactive } from 'vue'

/** A finished match, and when it ended (milliseconds since 1970). */
export type PlayedMatch = Omit<MatchReport, 'weapons'> & { at: number }

/** Everything done in the finished matches of this browser. */
export interface Career {
  matches: number
  wins: number
  frags: number
  deaths: number
  assists: number
  captures: number
  seconds: number
  weapons: WeaponRecords
  /** The last ones, most recent first. */
  history: PlayedMatch[]
}

const STORAGE_KEY = 'brutal-shift.career'
const HISTORY_LENGTH = 30

export const createCareer = (): Career => ({
  matches: 0,
  wins: 0,
  frags: 0,
  deaths: 0,
  assists: 0,
  captures: 0,
  seconds: 0,
  weapons: createWeaponRecords(),
  history: [],
})

export function addMatch(career: Career, { weapons, ...match }: MatchReport, at: number): Career {
  const totals = createWeaponRecords()
  for (const id of WEAPON_IDS) {
    for (const key of ['fired', 'hits', 'damage', 'destroyed'] as const)
      totals[id][key] = career.weapons[id][key] + weapons[id][key]
  }
  return {
    matches: career.matches + 1,
    wins: career.wins + Number(match.won),
    frags: career.frags + match.frags,
    deaths: career.deaths + match.deaths,
    assists: career.assists + match.assists,
    captures: career.captures + match.captures,
    seconds: career.seconds + match.seconds,
    weapons: totals,
    history: [{ ...match, at }, ...career.history].slice(0, HISTORY_LENGTH),
  }
}

type Fields = Record<string, unknown>
const fieldsOf = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? (value as Fields) : {}
const numberOf = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/** Keeps what makes sense of a stored text that anything may have altered. */
export function sanitizeCareer(stored: unknown): Career {
  const source = fieldsOf(stored)
  const career = createCareer()
  for (const key of ['matches', 'wins', 'frags', 'deaths', 'assists', 'captures', 'seconds'] as const)
    career[key] = numberOf(source[key])
  for (const id of WEAPON_IDS) {
    const record = fieldsOf(fieldsOf(source.weapons)[id])
    for (const key of ['fired', 'hits', 'damage', 'destroyed'] as const)
      career.weapons[id][key] = numberOf(record[key])
  }
  for (const value of Array.isArray(source.history) ? source.history.slice(0, HISTORY_LENGTH) : []) {
    const match = fieldsOf(value)
    const mode = parseMode(match.mode)
    const map = MAP_IDS.find((id) => id === match.map)
    if (!mode || !map) continue
    career.history.push({
      mode,
      map,
      won: match.won === true,
      at: numberOf(match.at),
      rank: numberOf(match.rank),
      players: numberOf(match.players),
      bots: numberOf(match.bots),
      seconds: numberOf(match.seconds),
      frags: numberOf(match.frags),
      deaths: numberOf(match.deaths),
      assists: numberOf(match.assists),
      captures: numberOf(match.captures),
    })
  }
  return career
}

function load(): Career {
  try {
    return sanitizeCareer(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'))
  } catch (error) {
    console.warn('Stored statistics are corrupted, starting again.', error)
    return createCareer()
  }
}

/** For the menu. */
export const career = reactive(createCareer())

/** Another tab may have played meanwhile. */
export function refreshCareer(): void {
  Object.assign(career, load())
}

/** Returns the time under which the match is kept. */
export function recordMatch(report: MatchReport): number {
  const at = Date.now()
  const updated = addMatch(load(), report, at)
  Object.assign(career, updated)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
  return at
}
