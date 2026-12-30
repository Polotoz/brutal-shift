import type { AccountProfile, AccountSession, ModeId, Ranking } from '@brutal-shift/shared'
import { reactive } from 'vue'
import { SERVER_URL } from '../networking/server.ts'

/*
 * Optional account on the game server. Everything works without one: it only adds a name nobody else
 * can take, and a place in the rankings.
 */

const STORAGE_KEY = 'brutal-shift.session'

/** A guest has no token. */
export const account = reactive({ name: '', token: null as string | null })
restore()

/** What went wrong, in words for the player. */
export class AccountProblem extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export const signIn = async (name: string, password: string): Promise<void> =>
  keep(await ask<AccountSession>('POST', '/sessions', { name, password }))

export const register = async (name: string, password: string): Promise<void> =>
  keep(await ask<AccountSession>('POST', '/accounts', { name, password }))

/** This browser forgets the session at once, even if the server cannot be told. */
export async function signOut(): Promise<void> {
  const ended = ask('DELETE', '/sessions')
  keep(null)
  await ended
}

export async function removeAccount(password: string): Promise<void> {
  await ask('DELETE', '/account', { password })
  keep(null)
}

export const loadRanking = (mode: ModeId): Promise<Ranking> => ask<Ranking>('GET', `/rankings/${mode}`)
export const loadProfile = (): Promise<AccountProfile> => ask<AccountProfile>('GET', '/account')

let isChecked = false
/** Finds out, once, whether the session kept from last time still means something. */
export async function checkAccount(): Promise<void> {
  if (isChecked || !account.token) return
  isChecked = true
  try {
    await loadProfile()
  } catch (error) {
    if (error instanceof AccountProblem && error.status === 401) keep(null)
    else console.warn('The account could not be checked.', error)
  }
}

async function ask<T>(method: string, path: string, body?: object): Promise<T> {
  let response: Response
  let text: string
  try {
    response = await fetch(`${SERVER_URL}/api${path}`, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(account.token && { Authorization: `Bearer ${account.token}` }),
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10_000),
    })
    // The answer may also stop halfway.
    text = await response.text()
  } catch (error) {
    console.warn('The accounts do not answer.', error)
    throw new AccountProblem(0, 'The server does not answer.')
  }
  const content: unknown = text ? JSON.parse(text) : null
  if (response.ok) return content as T
  const { message } = (content ?? {}) as { message?: string }
  throw new AccountProblem(response.status, message ?? 'Something went wrong. Try again.')
}

function keep(session: AccountSession | null): void {
  Object.assign(account, session ?? { name: '', token: null })
  if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  else localStorage.removeItem(STORAGE_KEY)
}

function restore(): void {
  try {
    const { name, token } = (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') ??
      {}) as Partial<AccountSession>
    if (typeof name === 'string' && typeof token === 'string') Object.assign(account, { name, token })
  } catch (error) {
    console.warn('The stored session is corrupted, playing as a guest.', error)
  }
}
