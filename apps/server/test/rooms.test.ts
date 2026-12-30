import {
  COMMANDS_MESSAGE,
  defaultRules,
  decodeEffects,
  decodeStatus,
  EFFECTS_MESSAGE,
  encodeCommands,
  MODES,
  NETWORK,
  parseRoomCode,
  quantizeCommand,
  ROOM_FULL,
  ROOM_NAME,
  STATUS_MESSAGE,
  type Effect,
  type RoomRules,
  type RoomSnapshot,
  type Status,
} from '@brutal-shift/shared'
import type { Server } from '@colyseus/core'
import { Client, type Room } from '@colyseus/sdk'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createGameServer } from '../src/gameServer.ts'

/** Not the default port: a development server may be running. */
const PORT = 25_671
const URL = `http://127.0.0.1:${PORT}`
let server: Server

beforeAll(async () => {
  server = await createGameServer()
  await server.listen(PORT, '127.0.0.1')
})
afterAll(() => server.gracefullyShutdown(false))

type ClientRoom = Room<unknown, RoomSnapshot>
const statuses = new WeakMap<ClientRoom, Status>()
const statusOf = (room: ClientRoom) => statuses.get(room)!
/** A room is usable once its state has arrived. */
async function ready(joining: Promise<ClientRoom>): Promise<ClientRoom> {
  const room = await joining
  const state = new Promise<void>((resolve) => room.onStateChange.once(() => resolve()))
  const status = new Promise<void>((resolve) =>
    room.onMessage(STATUS_MESSAGE, (bytes: Uint8Array) => {
      statuses.set(room, decodeStatus(bytes))
      resolve()
    }),
  )
  room.onMessage('*', () => undefined)
  await Promise.all([state, status])
  return room
}
const RULES = defaultRules('ffa', 'sector-09')
const create = (nickname: unknown, rules: Partial<RoomRules> = {}) =>
  ready(new Client(URL).create(ROOM_NAME, { nickname, isPrivate: true, rules: { ...RULES, ...rules } }))
const play = (mode: string) => ready(new Client(URL).joinOrCreate(ROOM_NAME, { nickname: 'GUEST', mode }))
const join = (code: string, nickname: unknown = 'GUEST') =>
  ready(new Client(URL).joinById(code, { nickname }))
const names = (room: ClientRoom) => [...room.state.players.values()].map(({ name }) => name)

/** Sends two commands every 1/60 s, like a real client: runs forward while shooting. */
function runForward(room: ClientRoom): () => void {
  let sequence = 0
  // Spawn points face an open path.
  const yaw = statusOf(room).spawnYaw
  const next = () =>
    quantizeCommand({
      sequence: ++sequence,
      forward: 1,
      right: 0,
      jump: false,
      fire: true,
      weapon: null,
      yaw,
      pitch: 0.25,
      seenAt: 0,
    })
  const timer = setInterval(
    () => room.sendBytes(COMMANDS_MESSAGE, encodeCommands([next(), next()], 42)),
    1000 / 60,
  )
  return () => clearInterval(timer)
}

describe('rooms', () => {
  it('answers the menu', async () => {
    const response = await fetch(`${URL}/health`)
    expect(await response.json()).toEqual({ status: 'ok', accounts: false })
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('two players meet with a code and see each other move', async () => {
    const host = await create('KRONOS')
    expect(parseRoomCode(host.roomId)).toBe(host.roomId)
    const guest = await join(host.roomId, 'VULCAN')
    await vi.waitFor(() => expect(names(host)).toEqual(['KRONOS', 'VULCAN']))
    await vi.waitFor(() => expect(names(guest)).toEqual(['KRONOS', 'VULCAN']))
    const seats = [...host.state.players.values()].map(({ seat }) => seat)
    expect(seats).toEqual([0, 1])

    const effects: Effect[] = []
    host.onMessage(EFFECTS_MESSAGE, (bytes: Uint8Array) => effects.push(...decodeEffects(bytes)))
    const seen = () => host.state.players.get(guest.sessionId)!
    const before = { x: seen().x, z: seen().z }
    const stop = runForward(guest)
    await vi.waitFor(() => expect(Math.hypot(seen().x - before.x, seen().z - before.z)).toBeGreaterThan(1))
    stop()
    expect(seen().pitch).toBe(0.25)
    expect(seen().ping).toBe(42)
    expect(statusOf(guest).acknowledged).toBeGreaterThan(10)
    expect(statusOf(guest).fighter.ammo.riveter).toBeLessThan(100)
    expect(effects[0]).toMatchObject({ type: 'shot', seat: 1, weapon: 'riveter' })
    expect(host.state.phase).toBe('countdown')

    await guest.leave()
    await vi.waitFor(() => expect(names(host)).toEqual(['KRONOS']))
    await host.leave()
  })

  it('sends snapshots at the planned rate', async () => {
    const room = await create('KRONOS')
    let snapshots = 0
    room.onStateChange(() => snapshots++)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(snapshots).toBeGreaterThan(NETWORK.snapshotRate * 0.7)
    expect(snapshots).toBeLessThan(NETWORK.snapshotRate * 1.3)
    await room.leave()
  })

  it('refuses unknown codes and full rooms, and cleans names', async () => {
    await expect(join('ZZZZZ')).rejects.toThrow()
    await expect(join('../health')).rejects.toThrow()
    const host = await create({ nested: true })
    expect(names(host)).toEqual(['OPERATOR'])
    const guests = await Promise.all(
      Array.from({ length: NETWORK.maxPlayers - 1 }, (_, i) => join(host.roomId, `GUEST ${i}`)),
    )
    await expect(join(host.roomId)).rejects.toThrow()
    await Promise.all([host, ...guests].map((room) => room.leave()))
  })

  it('everyone looks like the operator they chose, or like that of their seat', async () => {
    const host = await create('ONE')
    const arrive = (options: object) => ready(new Client(URL).joinById(host.roomId, options))
    const guests = [await arrive({ operator: 'foreman' }), await arrive({ operator: { id: 'diver' } })]
    await vi.waitFor(() => expect(host.state.players.size).toBe(3))
    expect([...host.state.players.values()].map(({ operator }) => operator)).toEqual([
      'foreman',
      'foreman',
      'lampman',
    ])
    await Promise.all([host, ...guests].map((room) => room.leave()))
  })

  it('private rooms are never found without their code, open ones are', async () => {
    const host = await create('KRONOS')
    await expect(new Client(URL).join(ROOM_NAME)).rejects.toThrow()
    const first = await play('ffa')
    const second = await play('ffa')
    expect(first.roomId).not.toBe(host.roomId)
    expect(second.roomId).toBe(first.roomId)
    await Promise.all([host, first, second].map((room) => room.leave()))
  })

  it('ignores levels sent by a client', async () => {
    const options = { nickname: 'EVE', mode: 'ffa', levels: null }
    const room = await ready(new Client(URL).create(ROOM_NAME, options))
    expect(room.state.players.size).toBe(1)
    await room.leave()
  })

  it('each mode has its own open matches, and a full duel sends the next player elsewhere', async () => {
    const rooms = [await play('duel'), await play('instagib'), await play('duel'), await play('duel')]
    const [first, other, second, third] = rooms.map(({ roomId }) => roomId)
    expect(second).toBe(first)
    expect(new Set([first, other, third]).size).toBe(3)
    expect(rooms[0]!.state.mode).toBe('duel')
    expect(MODES.duel.maps).toContain(rooms[0]!.state.map)
    expect(rooms[2]!.state.map).toBe(rooms[0]!.state.map)
    await Promise.all(rooms.map((room) => room.leave()))
  })

  it('a full duel can be watched, by a few people who take no seat', async () => {
    const watch = async (code: string) => {
      const room: ClientRoom = await new Client(URL).joinById(code, { watch: true })
      room.onMessage('*', () => undefined)
      await new Promise<void>((resolve) => room.onStateChange.once(() => resolve()))
      return room
    }
    const [host, rival] = [await play('duel'), await play('duel')]
    expect(rival.roomId).toBe(host.roomId)
    const crowd: ClientRoom[] = []
    for (let i = 0; i < NETWORK.maxSpectators; i++) crowd.push(await watch(host.roomId))
    await vi.waitFor(() => expect(host.state.spectators).toBe(NETWORK.maxSpectators))
    expect(host.state.players.size).toBe(2)
    await expect(watch(host.roomId)).rejects.toThrow()
    await expect(join(host.roomId)).rejects.toThrow()
    // Commands of someone who does not play are ignored.
    const [spectator] = crowd as [ClientRoom]
    statuses.set(spectator, statusOf(host))
    const stop = runForward(spectator)
    const { step } = spectator.state
    await vi.waitFor(() => expect(spectator.state.step).toBeGreaterThan(step + 20))
    stop()
    expect(spectator.state.players.has(spectator.sessionId)).toBe(false)

    await Promise.all(crowd.map((room) => room.leave()))
    await vi.waitFor(() => expect(host.state.spectators).toBe(0))
    // The seat of whoever leaves is offered again.
    await rival.leave()
    const next = await play('duel')
    expect(next.roomId).toBe(host.roomId)
    await Promise.all([host.leave(), next.leave()])
  })

  it('says that a room is full, not that it does not exist', async () => {
    const host = await create('KRONOS', { mode: 'duel', maxPlayers: 2, bots: 1 })
    const guest = await join(host.roomId)
    await expect(join(host.roomId)).rejects.toMatchObject({ code: ROOM_FULL })
    await expect(join('ZZZZZ')).rejects.not.toMatchObject({ code: ROOM_FULL })
    await Promise.all([host.leave(), guest.leave()])
  })

  it('a private room follows the rules of its creator', async () => {
    const rules = { mode: 'tdm', map: 'silo-12', maxPlayers: 2, friendlyFire: true, respawnDelay: 2 } as const
    const host = await create('KRONOS', rules)
    const guest = await join(host.roomId)
    const { mode, map, friendlyFire, respawnDelay, players, teamScores } = guest.state
    expect({ mode, map, friendlyFire, respawnDelay }).toEqual({
      mode: 'tdm',
      map: 'silo-12',
      friendlyFire: true,
      respawnDelay: 2,
    })
    expect([...players.values()].map(({ team }) => team)).toEqual([0, 1])
    expect([teamScores[0], teamScores[1]]).toEqual([0, 0])
    await expect(join(host.roomId)).rejects.toThrow()
    await Promise.all([host.leave(), guest.leave()])
  })

  it('refuses unknown modes and invalid rules', async () => {
    await expect(play('chess')).rejects.toThrow()
    await expect(new Client(URL).joinOrCreate(ROOM_NAME, {})).rejects.toThrow()
    await expect(create('EVE', { maxPlayers: 5000 })).rejects.toThrow()
    await expect(new Client(URL).create(ROOM_NAME, { isPrivate: true })).rejects.toThrow()
  })

  it.each([
    ['garbage', (room: ClientRoom) => room.sendBytes(COMMANDS_MESSAGE, new Uint8Array([1, 2, 3]))],
    ['unknown messages', (room: ClientRoom) => room.send('position', { x: 0, y: 0, z: 0 })],
    ['huge messages', (room: ClientRoom) => room.sendBytes(COMMANDS_MESSAGE, new Uint8Array(5000))],
    [
      'floods',
      (room: ClientRoom) => {
        for (let i = 0; i < 500; i++) room.sendBytes(COMMANDS_MESSAGE, encodeCommands([], 0))
      },
    ],
  ])('disconnects a client sending %s, and nobody else', async (_name, attack) => {
    const host = await create('KRONOS')
    const attacker = await join(host.roomId, 'EVE')
    attacker.reconnection.enabled = false
    const left = new Promise((resolve) => attacker.onLeave(resolve))
    attack(attacker)
    await left
    const { step } = host.state
    await vi.waitFor(() => expect(host.state.step).toBeGreaterThan(step + 10))
    await host.leave()
  })

  it('a player who loses the connection finds the same body again', async () => {
    const host = await create('KRONOS')
    const guest = await join(host.roomId, 'VULCAN')
    await vi.waitFor(() => expect(host.state.players.size).toBe(2))
    guest.reconnection.minUptime = 0
    const back = new Promise<void>((resolve) => guest.onReconnect(() => resolve()))
    guest.connection.close(4010)
    await vi.waitFor(() => expect(host.state.players.get(guest.sessionId)!.connected).toBe(false))
    await back
    await vi.waitFor(() => expect(host.state.players.get(guest.sessionId)!.connected).toBe(true))
    expect(host.state.players.size).toBe(2)
    await Promise.all([host.leave(), guest.leave()])
  })
})
