import { defaultRules, ROOM_NAME, type RoomRules, type RoomSnapshot } from '@brutal-shift/shared'
import type { Server } from '@colyseus/core'
import { Client, type Room } from '@colyseus/sdk'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createGameServer } from '../src/gameServer.ts'

/** Apart from the other room tests, which use up the requests one address may send. */
const PORT = 25_672
const URL = `http://127.0.0.1:${PORT}`
let server: Server

beforeAll(async () => {
  server = await createGameServer()
  await server.listen(PORT, '127.0.0.1')
})
afterAll(() => server.gracefullyShutdown(false))

type ClientRoom = Room<unknown, RoomSnapshot>
async function ready(joining: Promise<ClientRoom>): Promise<ClientRoom> {
  const room = await joining
  room.onMessage('*', () => undefined)
  await new Promise<void>((resolve) => room.onStateChange.once(() => resolve()))
  return room
}
const create = (nickname: string, changes: Partial<RoomRules>) => {
  const rules = { ...defaultRules('ffa', 'sector-09'), ...changes }
  return ready(new Client(URL).create(ROOM_NAME, { nickname, isPrivate: true, rules }))
}
const join = (code: string, nickname: string) => ready(new Client(URL).joinById(code, { nickname }))
const names = (room: ClientRoom) => [...room.state.players.values()].map(({ name }) => name)

describe('rooms with bots', () => {
  it('people replace them, and they come back', async () => {
    const host = await create('KRONOS', { maxPlayers: 3, bots: 2 })
    const bots = () => [...host.state.players.values()].filter(({ isBot }) => isBot)
    expect(bots()).toHaveLength(2)
    const [first] = bots()
    const before = { x: first!.x, z: first!.z }
    await vi.waitFor(() => expect(Math.hypot(first!.x - before.x, first!.z - before.z)).toBeGreaterThan(3))
    const guests = [await join(host.roomId, 'A'), await join(host.roomId, 'B')]
    await vi.waitFor(() => expect(names(host)).toEqual(['KRONOS', 'A', 'B']))
    await guests[0]!.leave()
    await vi.waitFor(() => expect(bots()).toHaveLength(1))
    await Promise.all([host.leave(), guests[1]!.leave()])
  })

  it('limits the bots of the whole server, and gives them back', async () => {
    const full = { maxPlayers: 12, bots: 11 }
    const rooms = await Promise.all(Array.from({ length: 9 }, () => create('KRONOS', full)))
    await expect(create('KRONOS', full)).rejects.toThrow()
    await Promise.all(rooms.map((room) => room.leave()))
    await vi.waitFor(async () => (await create('KRONOS', full)).leave())
  })
})
