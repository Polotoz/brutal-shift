import { randomInt } from 'node:crypto'
import {
  cleanNickname,
  COMMANDS_MESSAGE,
  createRoomCode,
  decodeCommands,
  defaultRules,
  EFFECTS_MESSAGE,
  encodeEffects,
  encodeStatus,
  MODES,
  NETWORK,
  operatorOfSeat,
  parseMode,
  parseOperator,
  parseRules,
  ROOM_FULL,
  STATUS_MESSAGE,
  WEAPON_IDS,
  type Level,
  type MapId,
  type RoomRules,
} from '@brutal-shift/shared'
import { CloseCode, matchMaker, Room, ServerError, type AuthContext, type Client } from '@colyseus/core'
import type { Account, Accounts } from '../accounts/accounts.ts'
import type { Navigation } from '../bots/navigation.ts'
import { BotSquad } from '../bots/squad.ts'
import { ArenaGame, STEPS_PER_SNAPSHOT, type ArenaPlayer } from '../game/arenaGame.ts'
import { AddressLimits } from './addressLimits.ts'
import { addressOf } from './rateLimit.ts'
import { FlagRecord, PlayerRecord, RoomState } from './roomState.ts'

/** Rooms are free to create: this keeps one visitor from exhausting the server. */
const MAX_ROOMS = 50
/** Bots of all rooms together. Each one takes about 0.4% of a processor core. */
const MAX_BOTS = 100
/** Clients send 60 messages per second. The margin covers what piles up during an interruption. */
const MAX_MESSAGES_PER_SECOND = 180

export interface Arena {
  level: Level
  navigation: Navigation
}

export interface ArenaRoomOptions {
  arenas: Readonly<Record<MapId, Arena>>
  /** Null when this server keeps none. Always given: it hides what a client may send under this name. */
  accounts: Accounts | null
  /** Chosen by the client: such a room is only reachable by people who know its code. */
  isPrivate?: unknown
  /** Sent by the client for an open match. */
  mode?: unknown
  /** Sent by the client for a private room. */
  rules?: unknown
}

interface JoinOptions {
  nickname?: unknown
  operator?: unknown
  watch?: unknown
  /** Of an account. */
  token?: unknown
}

const addresses = new AddressLimits()
let reservedBots = 0

/** Connects an ArenaGame to its players through Colyseus. */
export class ArenaRoom extends Room<{ state: RoomState }> {
  override state = new RoomState()
  override maxMessagesPerSecond = MAX_MESSAGES_PER_SECOND
  private game!: ArenaGame
  private squad!: BotSquad
  private bots = 0
  private maxPlayers = 0
  private isPrivate = false
  private readonly spectators = new Set<string>()
  private accounts: Accounts | null = null
  /** Accounts of the players who have one, by session. */
  private readonly members = new Map<string, Account>()

  /** Runs before a room is looked for or created. What it returns becomes `client.auth`. */
  static override async onAuth(_token: string, _options: unknown, { ip }: AuthContext): Promise<string> {
    const address = addressOf(typeof ip === 'string' ? ip : undefined)
    if (!addresses.allows(address, Date.now())) throw new ServerError(429, 'Too many requests.')
    return address
  }

  override async onCreate({ arenas, accounts, isPrivate, mode, rules }: ArenaRoomOptions): Promise<void> {
    if (matchMaker.stats.local.roomCount >= MAX_ROOMS) {
      throw new ServerError(503, 'The server is full.')
    }
    const chosen = isPrivate === true ? parseRules(rules) : openRules(mode)
    if (!chosen) throw new ServerError(400, 'Invalid rules.')
    const { map, friendlyFire, respawnDelay, bots, mutators } = chosen
    if (reservedBots + bots > MAX_BOTS) throw new ServerError(503, 'The server is full.')
    reservedBots += this.bots = bots
    this.maxPlayers = chosen.maxPlayers
    this.isPrivate = isPrivate === true
    this.accounts = accounts
    this.maxClients = chosen.maxPlayers + NETWORK.maxSpectators
    Object.assign(this.state, { mode: chosen.mode, map, friendlyFire, respawnDelay })
    const { level, navigation } = arenas[map]
    this.game = new ArenaGame(level, chosen)
    this.squad = new BotSquad(this.game, navigation, chosen)
    this.state.mutators.push(...mutators)
    this.state.teamScores.push(...this.game.teamScores)
    this.state.flags.push(...(this.game.flags?.all ?? []).map(() => new FlagRecord()))
    this.publishFlags()
    this.state.itemsAvailable.push(...this.game.combat.items.map(() => true))
    this.roomId = await freeCode()
    if (this.isPrivate) await this.setPrivate()
    this.onMessageBytes(COMMANDS_MESSAGE, (client: Client, bytes: Uint8Array) => {
      const message = decodeCommands(bytes)
      if (!message) {
        client.leave(CloseCode.WITH_ERROR, 'Malformed message')
        return
      }
      this.game.receive(client.sessionId, message.commands)
      const record = this.state.players.get(client.sessionId)
      if (record) record.ping = message.ping
    })
    this.setFixedTimestep(() => this.step(), NETWORK.serverRate)
    // Snapshots leave right after a step instead of following their own timer. Only once the loop
    // runs: Colyseus would otherwise start a second one, and both would share the elapsed time.
    this.patchRate = null
  }

  /** The name of an account belongs to its owner. */
  private guestName(nickname: unknown): string {
    const name = cleanNickname(nickname)
    return this.accounts?.isTaken(name) ? 'GUEST' : name
  }

  override async onJoin(client: Client, options?: JoinOptions): Promise<void> {
    const isSpectator = options?.watch === true
    if (isSpectator ? this.spectators.size >= NETWORK.maxSpectators : this.isFull)
      throw new ServerError(ROOM_FULL, 'The room is full.')
    addresses.enter(client.auth as string)
    if (isSpectator) {
      this.spectators.add(client.sessionId)
      this.state.spectators = this.spectators.size
      return
    }
    this.squad.fill(1)
    let account = this.accounts?.identify(options?.token) ?? null
    // Nobody plays against themselves for the rankings.
    if ([...this.members.values()].some(({ id }) => id === account?.id)) account = null
    if (account) this.members.set(client.sessionId, account)
    const name = account?.name ?? this.guestName(options?.nickname)
    this.show(this.game.join(client.sessionId), name, options?.operator)
    this.showBots()
    this.sendStatus(client)
    await this.updateListing()
  }

  override onDrop(client: Client): void {
    this.setConnected(client, false)
    // `onLeave` follows if the player does not come back in time.
    this.allowReconnection(client, NETWORK.reconnectionTime).catch(() => undefined)
  }

  override onReconnect(client: Client): void {
    this.setConnected(client, true)
  }

  override async onLeave(client: Client): Promise<void> {
    addresses.leave(client.auth as string)
    if (this.spectators.delete(client.sessionId)) {
      this.state.spectators = this.spectators.size
      return
    }
    this.members.delete(client.sessionId)
    this.game.leave(client.sessionId)
    this.state.players.delete(client.sessionId)
    this.squad.fill()
    this.showBots()
    await this.updateListing()
  }

  /** Bots leave their seat to people. */
  private get isFull(): boolean {
    return this.game.players.size - this.squad.bots.size >= this.maxPlayers
  }

  /** Whoever wants to play is not sent to a room where one can only watch. Its code still works. */
  private async updateListing(): Promise<void> {
    if (!this.isPrivate) await this.setPrivate(this.isFull)
  }

  override onDispose(): void {
    reservedBots -= this.bots
  }

  /** Makes a player visible to everyone. `asked` is the operator sent by the client, if any. */
  private show(player: ArenaPlayer, name: string, asked?: unknown): void {
    const record = new PlayerRecord()
    const { seat, isBot } = player
    const operator = parseOperator(asked) ?? operatorOfSeat(seat)
    Object.assign(record, { name, seat, isBot, operator })
    publish(player, record)
    this.state.players.set(player.combatant.id, record)
  }

  /** Follows the comings and goings of the bots. */
  private showBots(): void {
    const { bots } = this.squad
    for (const [id, { isBot }] of [...this.state.players])
      if (isBot && !bots.has(id)) this.state.players.delete(id)
    for (const [id, { player }] of bots) if (!this.state.players.has(id)) this.show(player, id)
  }

  private setConnected(client: Client, connected: boolean): void {
    const player = this.game.players.get(client.sessionId)
    if (player) player.connected = connected
  }

  private sendStatus(client: Client): void {
    client.sendBytes(STATUS_MESSAGE, encodeStatus(this.game.status(client.sessionId)))
  }

  private publishFlags(): void {
    this.game.flags?.all.forEach(({ isHome, carrier, position }, i) => {
      const record = this.state.flags[i]!
      record.isHome = isHome
      record.carrier = carrier?.seat ?? -1
      // Everyone already knows where the carrier is.
      if (!carrier) Object.assign(record, position)
    })
  }

  private step(): void {
    const { game, state } = this
    this.squad.play()
    const { effects, messages } = game.advance()
    if (effects.length > 0) this.broadcastBytes(EFFECTS_MESSAGE, encodeEffects(effects), {})
    for (const { to, type, content } of messages) {
      const member = to !== null && type === 'report' ? this.members.get(to) : undefined
      // Whoever opens a private room chooses its rules and its opponents: it proves nothing.
      if (member && type === 'report' && !this.isPrivate) this.accounts?.record(member.id, content)
      if (to === null) this.broadcast(type, content)
      else this.clients.getById(to)?.send(type, content)
    }
    state.step = game.step
    if (game.step % STEPS_PER_SNAPSHOT !== 0) return

    for (const client of this.clients) {
      if (game.players.has(client.sessionId)) this.sendStatus(client)
    }
    state.phase = game.match.phase
    state.endsAt = game.match.endsAt
    state.winner = game.match.winner
    game.teamScores.forEach((frags, team) => (state.teamScores[team] = frags))
    this.publishFlags()
    game.combat.items.forEach(({ respawnIn }, i) => {
      const isAvailable = respawnIn === 0
      if (state.itemsAvailable[i] !== isAvailable) state.itemsAvailable[i] = isAvailable
    })
    for (const [id, player] of game.players) publish(player, state.players.get(id)!)
    this.broadcastPatch()
  }
}

/** Open matches follow the usual rules, in one of the maps made for the mode. */
function openRules(value: unknown): RoomRules | null {
  const mode = parseMode(value)
  if (!mode) return null
  const { maps } = MODES[mode]
  return defaultRules(mode, maps[randomInt(maps.length)]!)
}

async function freeCode(): Promise<string> {
  for (;;) {
    const code = createRoomCode((below) => randomInt(below))
    if ((await matchMaker.query({ roomId: code })).length === 0) return code
  }
}

function publish(player: ArenaPlayer, record: PlayerRecord): void {
  const { position, velocity, grounded } = player.combatant.player
  record.connected = player.connected
  record.team = player.team
  record.x = position.x
  record.y = position.y
  record.z = position.z
  record.velocityX = velocity.x
  record.velocityY = velocity.y
  record.velocityZ = velocity.z
  record.grounded = grounded
  record.yaw = player.yaw
  record.pitch = player.pitch
  record.weapon = WEAPON_IDS.indexOf(player.combatant.fighter.weapon)
  record.alive = !player.revival
  record.frags = player.score.frags
  record.deaths = player.score.deaths
  record.assists = player.score.assists
  record.captures = player.score.captures
}
