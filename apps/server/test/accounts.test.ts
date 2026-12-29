import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createWeaponRecords,
  defaultRules,
  ROOM_NAME,
  type AccountProfile,
  type AccountSession,
  type MatchReport,
  type Ranking,
  type RoomSnapshot,
} from '@brutal-shift/shared'
import { matchMaker, type Server } from '@colyseus/core'
import { Client, type Room } from '@colyseus/sdk'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Accounts } from '../src/accounts/accounts.ts'
import type { ArenaGame } from '../src/game/arenaGame.ts'
import { createGameServer } from '../src/gameServer.ts'

const PORT = 25_681
const URL = `http://127.0.0.1:${PORT}`
const PASSWORD = 'correct horse battery'
let server: Server
let visitors = 0

beforeAll(async () => {
  server = await createGameServer(':memory:')
  await server.listen(PORT, '127.0.0.1')
})
afterAll(() => server.gracefullyShutdown(false))

/** Everyone comes from another address, unless told otherwise. */
async function ask<T>(
  method: string,
  path: string,
  {
    token,
    body,
    address = `10.0.0.${visitors++}`,
  }: { token?: string; body?: unknown; address?: string } = {},
): Promise<{ status: number; content: T }> {
  const response = await fetch(`${URL}/api${path}`, {
    method,
    headers: { 'X-Real-IP': address, ...(token && { Authorization: `Bearer ${token}` }) },
    ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  })
  const text = await response.text()
  return { status: response.status, content: (text ? JSON.parse(text) : null) as T }
}
const signUp = async (name: string): Promise<AccountSession> => {
  const { status, content } = await ask<AccountSession>('POST', '/accounts', {
    body: { name, password: PASSWORD },
  })
  expect(status).toBe(201)
  return content
}
const profile = (token: string) => ask<AccountProfile>('GET', '/account', { token })

describe('accounts', () => {
  it('are created once, whatever the case, then opened with the right password only', async () => {
    const { token } = await signUp('Vulcan')
    expect(await profile(token)).toEqual({ status: 200, content: { name: 'Vulcan', records: [] } })
    expect((await ask('POST', '/accounts', { body: { name: 'VULCAN', password: PASSWORD } })).status).toBe(
      409,
    )

    const again = await ask<AccountSession>('POST', '/sessions', {
      body: { name: 'vulcan', password: PASSWORD },
    })
    expect(again).toMatchObject({ status: 201, content: { name: 'Vulcan' } })
    expect(again.content.token).not.toBe(token)
    const wrong = await ask('POST', '/sessions', { body: { name: 'Vulcan', password: 'wrong password' } })
    const unknown = await ask('POST', '/sessions', { body: { name: 'Nobody', password: PASSWORD } })
    expect(wrong.status).toBe(401)
    expect(unknown).toEqual(wrong)
  })

  it.each([
    [{ name: 'ab', password: PASSWORD }, 400],
    [{ name: 'Operator', password: PASSWORD }, 409],
    [{ name: "x' OR 1=1 --", password: PASSWORD }, 400],
    [{ name: 'Vulcаn', password: PASSWORD }, 400],
    [{ name: 'Shorty', password: 'too short' }, 400],
    [{ name: 'Lengthy', password: 'x'.repeat(200) }, 400],
    [{ name: { $ne: null }, password: PASSWORD }, 400],
    [{}, 400],
    ['[', 400],
    ['null', 400],
  ])('refuse %j', async (body, status) => {
    expect((await ask('POST', '/accounts', { body })).status).toBe(status)
  })

  it('refuse long requests', async () => {
    const answer = ask('POST', '/accounts', { body: 'x'.repeat(5000) })
    // The connection may be cut before the answer.
    expect(
      await answer.then(
        ({ status }) => status,
        () => 413,
      ),
    ).toBe(413)
  })

  it('end a session without touching the others, and forget a deleted account', async () => {
    const { token } = await signUp('Ingot')
    const other = await ask<AccountSession>('POST', '/sessions', {
      body: { name: 'Ingot', password: PASSWORD },
    })
    expect((await ask('DELETE', '/sessions', { token })).status).toBe(204)
    expect((await profile(token)).status).toBe(401)
    const { token: open } = other.content
    expect((await profile(open)).status).toBe(200)

    const refused = await ask('DELETE', '/account', { token: open, body: { password: 'wrong password' } })
    expect(refused.status).toBe(401)
    const removed = await ask('DELETE', '/account', { token: open, body: { password: PASSWORD } })
    expect(removed.status).toBe(204)
    expect((await profile(open)).status).toBe(401)
    await signUp('Ingot')
  })

  it('make guessing a password hopeless', async () => {
    const body = { name: 'Vulcan', password: 'a wrong guess' }
    const statuses: number[] = []
    for (let i = 0; i < 12; i++)
      statuses.push((await ask('POST', '/sessions', { body, address: '10.9.9.9' })).status)
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401))
    expect(statuses.slice(10)).toEqual([429, 429])
  })

  it('answer nothing else', async () => {
    expect((await ask('GET', '/accounts')).status).toBe(404)
    expect((await ask('GET', '/rankings/nothing')).status).toBe(404)
    expect((await ask('GET', '/account')).status).toBe(401)
    expect((await profile('invented')).status).toBe(401)
  })
})

const report = (changes: Partial<MatchReport>): MatchReport => ({
  mode: 'duel',
  map: 'silo-12',
  won: false,
  rank: 1,
  players: 2,
  bots: 0,
  seconds: 600,
  frags: 10,
  deaths: 5,
  assists: 0,
  captures: 0,
  weapons: createWeaponRecords(),
  ...changes,
})

it('the file keeps everything, for its owner only, and nothing readable about secrets', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'brutal-shift-'))
  const path = join(folder, 'new', 'accounts.db')
  try {
    let accounts = new Accounts(path)
    const { token } = await accounts.register('Dross', PASSWORD)
    const { id } = accounts.identify(token)!
    const [low, high] = ['Low', 'High'].map((name) => accounts.register(name, PASSWORD))
    const idOf = async (session: Promise<AccountSession>) => accounts.identify((await session).token)!.id
    accounts.record(await idOf(low!), report({ frags: 99 }))
    accounts.record(await idOf(high!), report({ won: true }))
    accounts.record(id, report({ won: true }))
    accounts.record(id, report({ won: true, deaths: 1 }))
    accounts.close()
    expect(statSync(path).mode & 0o077).toBe(0)

    accounts = new Accounts(path)
    expect(accounts.identify(token)).toEqual({ id, name: 'Dross' })
    expect(accounts.ranking('duel').map(({ name }) => name)).toEqual(['Dross', 'High', 'Low'])
    expect(accounts.ranking('ffa')).toEqual([])
    expect(accounts.profileOf({ id, name: 'Dross' }).records).toEqual([
      { mode: 'duel', matches: 2, wins: 2, frags: 20, deaths: 6, assists: 0, captures: 0, seconds: 1200 },
    ])
    vi.useFakeTimers({ now: Date.now() + 31 * 24 * 3600 * 1000 })
    expect(accounts.identify(token)).toBeNull()
    vi.useRealTimers()
    await accounts.remove({ id, name: 'Dross' }, PASSWORD)
    accounts.record(id, report({}))
    expect(accounts.ranking('duel')).toHaveLength(2)
    accounts.close()
  } finally {
    vi.useRealTimers()
    rmSync(folder, { recursive: true })
  }
})

describe('in a room', () => {
  type ClientRoom = Room<unknown, RoomSnapshot>
  const names = (room: ClientRoom) => [...room.state.players.values()].map(({ name }) => name).sort()
  const gameOf = (room: ClientRoom) =>
    (matchMaker.getLocalRoomById(room.roomId) as unknown as { game: ArenaGame }).game
  const listen = (room: ClientRoom) => {
    room.onMessage('*', () => undefined)
    return room
  }

  /** A whole match, won by the first player at once. */
  async function finish(room: ClientRoom): Promise<void> {
    const game = gameOf(room)
    await vi.waitUntil(() => game.match.phase === 'countdown')
    game.match.endsAt = game.step + 1
    await vi.waitUntil(() => game.match.phase === 'playing')
    game.players.get(room.sessionId)!.score.frags = 3
    game.match.endsAt = game.step + 1
    await vi.waitUntil(() => game.match.phase === 'finished')
  }

  it('give their name, and remember open matches only', async () => {
    const [first, second] = [await signUp('Piston'), await signUp('Girder')]
    const enter = ({ token }: { token: unknown }, options: object) =>
      new Client(URL).joinOrCreate(ROOM_NAME, { nickname: 'LIAR', token, ...options }).then(listen)
    const host = await enter(first, { mode: 'duel' })
    const guest = await enter(second, { mode: 'duel' })
    await vi.waitUntil(() => host.state.players?.size === 2)
    expect(guest.roomId).toBe(host.roomId)
    expect(names(host)).toEqual(['Girder', 'Piston'])
    await finish(host)
    const expected = [{ mode: 'duel', matches: 1, wins: 1, frags: 3, deaths: 0, assists: 0, captures: 0 }]
    expect((await profile(first.token)).content.records).toMatchObject(expected)
    expect((await profile(second.token)).content.records).toMatchObject([{ matches: 1, wins: 0 }])
    const { content } = await ask<Ranking>('GET', '/rankings/duel')
    expect(content.map(({ name }) => name)).toEqual(['Piston', 'Girder'])
    await Promise.all([host.leave(), guest.leave()])

    const rules = { ...defaultRules('duel', 'silo-12'), bots: 1 }
    const own = await new Client(URL)
      .create(ROOM_NAME, { token: first.token, rules, isPrivate: true })
      .then(listen)
    await finish(own as ClientRoom)
    expect((await profile(first.token)).content.records).toMatchObject(expected)
    await own.leave()
  }, 20_000)

  it('count once in the same room, and mean nothing when invented', async () => {
    const { token } = await signUp('Torque')
    const enter = (options: object) =>
      new Client(URL).joinOrCreate(ROOM_NAME, { mode: 'ffa', nickname: 'GUEST', ...options }).then(listen)
    const rooms = [
      await enter({ token }),
      await enter({ token }),
      await enter({ token: 'invented', nickname: 'TORQUE' }),
    ]
    await vi.waitUntil(() => rooms[0]!.state.players?.size === 3)
    expect(names(rooms[0] as ClientRoom)).toEqual(['GUEST', 'GUEST', 'Torque'])
    await Promise.all(rooms.map((room) => room.leave()))
  })
})

it('do not exist without a file, even if a client pretends otherwise', async () => {
  const plain = await createGameServer('')
  await plain.listen(PORT + 1, '127.0.0.1')
  const address = `http://127.0.0.1:${PORT + 1}`
  expect(await (await fetch(`${address}/health`)).json()).toEqual({ status: 'ok', accounts: false })
  expect((await fetch(`${address}/api/rankings/duel`)).status).toBe(404)
  const room = await new Client(address).joinOrCreate(ROOM_NAME, {
    mode: 'ffa',
    token: 'x',
    accounts: { a: 1 },
  })
  room.onMessage('*', () => undefined)
  await room.leave()
})
