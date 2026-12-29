import { MAP_IDS, MAPS, type MapId } from '../maps/index.ts'
import { BOT_SKILL_IDS, type BotSkillId } from './bots.ts'
import { NORMAL_ARSENAL, type Arsenal } from './combat.ts'
import { DEFAULT_MOVEMENT, type MovementConfig } from './movement.ts'
import { NETWORK } from './network.ts'
import type { WeaponId } from './weapons.ts'

/** Common to every mode. */
export const MATCH = {
  /** Seconds between the arrival of enough players and the start. */
  countdown: 5,
  /** Seconds during which the results stay on screen before the next match. */
  results: 12,
  /** Someone else who took this much from the victim during the last seconds gets an assist. */
  assist: { damage: 25, seconds: 10 },
  /** Falling into the pit this soon after a hit counts as a frag for whoever hit last, seconds. */
  pushSeconds: 5,
} as const

/** When the dead come back, seconds after death. */
export interface RespawnRule {
  /** Before that, the player may not ask for it. */
  earliest: number
  /** Without asking. */
  automatic: number
}

export interface ModeDefinition {
  name: string
  minPlayers: number
  maxPlayers: number
  /** Seconds. When the first place is shared at the end, the next frag decides. */
  duration: number
  /** Frags, or captures when there are flags, that end the match early. */
  scoreLimit: number | null
  /** Two teams against each other instead of everyone for themselves. */
  teams: boolean
  /** Only the flags of the other team brought home count for a team. */
  flags: boolean
  arsenal: Readonly<Arsenal>
  /** Each frag gives the next weapon, and only that one. After the last one, starts again. */
  ladder: readonly WeaponId[] | null
  respawn: RespawnRule
  /** Open matches take place in one of these. */
  maps: readonly MapId[]
}

export const MODE_IDS = ['ffa', 'duel', 'tdm', 'instagib', 'ctf', 'gungame', 'rockets'] as const
export type ModeId = (typeof MODE_IDS)[number]

const NORMAL_RESPAWN: RespawnRule = { earliest: 0.5, automatic: 3 }
const QUICK_RESPAWN: RespawnRule = { earliest: 0.3, automatic: 1 }
/** Everyone comes back next to the flag they defend: attackers need time to leave with it. */
const SLOW_RESPAWN: RespawnRule = { earliest: 3, automatic: 5 }

export const MODES: Readonly<Record<ModeId, ModeDefinition>> = {
  ffa: {
    name: 'FREE FOR ALL',
    minPlayers: 2,
    maxPlayers: NETWORK.maxPlayers,
    duration: 600,
    scoreLimit: 30,
    teams: false,
    flags: false,
    arsenal: NORMAL_ARSENAL,
    ladder: null,
    respawn: NORMAL_RESPAWN,
    maps: ['sector-09', 'exhaust-88', 'drydock-31'],
  },
  duel: {
    name: 'DUEL',
    minPlayers: 2,
    maxPlayers: 2,
    duration: 600,
    // Controlling the items for ten minutes is the whole point.
    scoreLimit: null,
    teams: false,
    flags: false,
    arsenal: NORMAL_ARSENAL,
    ladder: null,
    respawn: NORMAL_RESPAWN,
    maps: ['silo-12', 'cistern-26', 'sector-09'],
  },
  tdm: {
    name: 'TEAM DEATHMATCH',
    minPlayers: 2,
    maxPlayers: NETWORK.maxPlayers,
    duration: 600,
    scoreLimit: 50,
    teams: true,
    flags: false,
    arsenal: NORMAL_ARSENAL,
    ladder: null,
    respawn: NORMAL_RESPAWN,
    maps: ['drydock-31', 'crusher-63', 'terminal-47', 'sector-09'],
  },
  instagib: {
    name: 'INSTAGIB',
    minPlayers: 2,
    maxPlayers: NETWORK.maxPlayers,
    duration: 600,
    scoreLimit: 30,
    teams: false,
    flags: false,
    arsenal: { ...NORMAL_ARSENAL, weapon: 'lancer', unlimitedAmmo: true, oneHit: true, items: 'none' },
    ladder: null,
    respawn: QUICK_RESPAWN,
    maps: MAP_IDS,
  },
  ctf: {
    name: 'CAPTURE THE FLAG',
    minPlayers: 2,
    maxPlayers: NETWORK.maxPlayers,
    duration: 600,
    scoreLimit: 5,
    teams: true,
    flags: true,
    arsenal: NORMAL_ARSENAL,
    ladder: null,
    respawn: SLOW_RESPAWN,
    maps: ['terminal-47', 'crusher-63'],
  },
  gungame: {
    name: 'GUN GAME',
    minPlayers: 2,
    maxPlayers: NETWORK.maxPlayers,
    duration: 600,
    // Three times every weapon. The last frag is for the LANCER.
    scoreLimit: 18,
    teams: false,
    flags: false,
    arsenal: { ...NORMAL_ARSENAL, unlimitedAmmo: true, items: 'vitals' },
    ladder: ['riveter', 'breacher', 'arc9', 'foundry', 'demolisher', 'lancer'],
    respawn: QUICK_RESPAWN,
    maps: MAP_IDS,
  },
  rockets: {
    name: 'ROCKET ARENA',
    minPlayers: 2,
    maxPlayers: NETWORK.maxPlayers,
    duration: 600,
    scoreLimit: 30,
    teams: false,
    flags: false,
    // Nothing on the floor gives health back: blast jumps must be free.
    arsenal: {
      weapon: 'demolisher',
      armor: 100,
      unlimitedAmmo: true,
      oneHit: false,
      selfDamage: false,
      items: 'none',
    },
    ladder: null,
    respawn: QUICK_RESPAWN,
    maps: MAP_IDS,
  },
}

export const FLAGS = {
  /** Distance at which a flag is taken, brought back or captured, meters. */
  reach: 1.3,
  /** A flag left on the floor goes back by itself after this long. */
  returnSeconds: 25,
} as const

/** Where this mode can be played. */
export const mapsFor = (mode: ModeId): readonly MapId[] =>
  MODES[mode].flags ? MAP_IDS.filter((id) => MAPS[id].flags) : MAP_IDS

export const TEAMS = ['FURNACE', 'COOLANT'] as const
/** Index in TEAMS. */
export type Team = 0 | 1

export const MUTATOR_IDS = ['moonGravity', 'doubleSpeed', 'endlessAmmo'] as const
/** Changes to the usual rules that go with any mode. */
export type MutatorId = (typeof MUTATOR_IDS)[number]

export const MUTATORS: Readonly<Record<MutatorId, { name: string }>> = {
  moonGravity: { name: 'MOON GRAVITY' },
  doubleSpeed: { name: 'DOUBLE SPEED' },
  endlessAmmo: { name: 'ENDLESS AMMO' },
}

/** Less than a third of the usual gravity: with a sixth, as on the real Moon, jumps last 4 seconds. */
const MOON_GRAVITY = 0.3

export const movementOf = (mutators: readonly MutatorId[]): Readonly<MovementConfig> => ({
  ...DEFAULT_MOVEMENT,
  gravity: DEFAULT_MOVEMENT.gravity * (mutators.includes('moonGravity') ? MOON_GRAVITY : 1),
  groundSpeed: DEFAULT_MOVEMENT.groundSpeed * (mutators.includes('doubleSpeed') ? 2 : 1),
})

export const arsenalOf = ({ mode, mutators }: Pick<RoomRules, 'mode' | 'mutators'>): Readonly<Arsenal> => {
  const { arsenal } = MODES[mode]
  return { ...arsenal, unlimitedAmmo: arsenal.unlimitedAmmo || mutators.includes('endlessAmmo') }
}

/** The only weapon of someone with this many frags, or null when the mode leaves the choice. */
export const ladderWeapon = ({ ladder }: ModeDefinition, frags: number): WeaponId | null =>
  ladder && ladder[Math.max(0, frags) % ladder.length]!

/** What the creator of a private room may choose. */
export interface RoomRules {
  mode: ModeId
  map: MapId
  maxPlayers: number
  /** Whether shots hurt people of the same team. */
  friendlyFire: boolean
  /** Shortest time before coming back, seconds. */
  respawnDelay: number
  /** Bots that play as long as nobody needs their seat. */
  bots: number
  botSkill: BotSkillId
  mutators: readonly MutatorId[]
}

export const RESPAWN_DELAYS = [0.3, 0.5, 1, 2, 3] as const

/** The rules of open matches. */
export const defaultRules = (mode: ModeId, map: MapId): RoomRules => ({
  mode,
  map,
  maxPlayers: MODES[mode].maxPlayers,
  friendlyFire: false,
  respawnDelay: MODES[mode].respawn.earliest,
  bots: 0,
  botSkill: 'normal',
  mutators: [],
})

export const respawnRule = ({
  mode,
  respawnDelay,
}: Pick<RoomRules, 'mode' | 'respawnDelay'>): RespawnRule => ({
  earliest: respawnDelay,
  automatic: Math.max(respawnDelay, MODES[mode].respawn.automatic),
})

const isOneOf = <T>(values: readonly T[], value: unknown): value is T =>
  (values as readonly unknown[]).includes(value)

export const parseMode = (value: unknown): ModeId | null => (isOneOf(MODE_IDS, value) ? value : null)

/** Null unless every one exists, and only once. */
export function parseMutators(value: unknown): MutatorId[] | null {
  if (!Array.isArray(value) || value.length > MUTATOR_IDS.length) return null
  const mutators = value.filter((each) => isOneOf(MUTATOR_IDS, each))
  return new Set(mutators).size === value.length ? mutators : null
}

/** Reads the rules sent by an untrusted client. Returns null unless they are entirely valid. */
export function parseRules(value: unknown): RoomRules | null {
  if (typeof value !== 'object' || value === null) return null
  const fields = value as Record<string, unknown>
  const { mode, map, maxPlayers, friendlyFire, respawnDelay, bots, botSkill } = fields
  if (!isOneOf(MODE_IDS, mode) || !isOneOf(mapsFor(mode), map)) return null
  if (typeof friendlyFire !== 'boolean' || !isOneOf(RESPAWN_DELAYS, respawnDelay)) return null
  const { minPlayers, maxPlayers: most } = MODES[mode]
  if (typeof maxPlayers !== 'number' || !Number.isInteger(maxPlayers)) return null
  if (maxPlayers < minPlayers || maxPlayers > most) return null
  // Whoever opens the room needs a seat.
  if (typeof bots !== 'number' || !Number.isInteger(bots) || bots < 0 || bots >= maxPlayers) return null
  if (!isOneOf(BOT_SKILL_IDS, botSkill)) return null
  const mutators = parseMutators(fields.mutators)
  if (!mutators) return null
  return { mode, map, maxPlayers, friendlyFire, respawnDelay, bots, botSkill, mutators }
}

export const MATCH_PHASES = ['waiting', 'countdown', 'playing', 'overtime', 'finished'] as const
/** Fighting is always possible except when finished, but only counts while playing or in overtime. */
export type MatchPhase = (typeof MATCH_PHASES)[number]

export interface Score {
  frags: number
  deaths: number
  assists: number
  /** Flags brought home. */
  captures: number
}

export const createScore = (): Score => ({ frags: 0, deaths: 0, assists: 0, captures: 0 })

export const pointsOf = ({ frags, assists, captures }: Score): number =>
  captures * 500 + frags * 100 + assists * 50

/** Best first. */
export const compareScores = (a: Score, b: Score): number =>
  b.captures - a.captures || b.frags - a.frags || b.assists - a.assists || a.deaths - b.deaths
