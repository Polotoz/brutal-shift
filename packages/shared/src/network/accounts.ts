import type { ModeId, Score } from '../configuration/match.ts'

/*
 * Contract of the optional accounts, see docs/ACCOUNTS.md. Nothing in the game needs one.
 */

export const PASSWORD_LENGTH = { min: 10, max: 128 } as const

/** Letters that nobody can confuse with others: an account name must not imitate another one. */
export const isAccountName = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{3,16}$/.test(value)

export const isPassword = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= PASSWORD_LENGTH.min && value.length <= PASSWORD_LENGTH.max

/** What an account did in the open matches of a mode. */
export interface ModeRecord extends Score {
  mode: ModeId
  matches: number
  wins: number
  seconds: number
}

export interface AccountProfile {
  name: string
  records: ModeRecord[]
}

/** What only its owner knows. The token stands for the password until it expires. */
export interface AccountSession {
  name: string
  token: string
}

/** Best first. */
export type Ranking = (Omit<ModeRecord, 'mode'> & { name: string })[]
