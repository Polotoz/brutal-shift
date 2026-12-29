import { resolve } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  DEFAULT_MOVEMENT,
  initPhysics,
  Level,
  MAP_IDS,
  MAPS,
  ROOM_NAME,
  TICK_SECONDS,
  type MapId,
} from '@brutal-shift/shared'
import { Server } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { Accounts } from './accounts/accounts.ts'
import { createAccountRoutes } from './accounts/routes.ts'
import { Navigation } from './bots/navigation.ts'
import { ArenaRoom, type Arena } from './rooms/arenaRoom.ts'

/** Commands are small: anything bigger is not from the game. */
const MAX_MESSAGE_BYTES = 1024

/**
 * Creates the server without starting to listen. `database` is the file that keeps the accounts:
 * without it, there are none.
 */
export async function createGameServer(database = process.env.DATABASE): Promise<Server> {
  await initPhysics()
  const accounts = database ? new Accounts(database === ':memory:' ? database : resolve(database)) : null
  // Nothing in them changes while playing: every room in a map uses the same ones.
  const arenas = Object.fromEntries(MAP_IDS.map((id) => [id, loadArena(id)])) as Record<MapId, Arena>

  const server = new Server({
    greet: false,
    transport: new WebSocketTransport({ maxPayload: MAX_MESSAGE_BYTES }),
    express: (app) => {
      app.get('/health', (_request: IncomingMessage, response: ServerResponse) => {
        // Public, read-only status: any origin may display it.
        response.setHeader('Access-Control-Allow-Origin', '*')
        response.setHeader('Content-Type', 'application/json')
        response.end(JSON.stringify({ status: 'ok', accounts: accounts !== null }))
      })
      if (accounts) app.use('/api', createAccountRoutes(accounts))
    },
  })
  server.onShutdown(() => accounts?.close())
  server.define(ROOM_NAME, ArenaRoom, { arenas, accounts }).filterBy(['mode'])
  return server
}

function loadArena(id: MapId): Arena {
  const level = new Level(MAPS[id], { ...DEFAULT_MOVEMENT })
  for (const spawn of level.map.spawns) {
    const player = level.spawn(spawn)
    for (let i = 0; i < 10; i++)
      level.tick(player, { forward: 0, right: 0, jump: false, yaw: 0 }, TICK_SECONDS)
    if (!player.grounded) throw new Error(`Invalid spawn point in ${id} at ${spawn.position.join(', ')}`)
  }
  return { level, navigation: Navigation.load(id, level.world) }
}
