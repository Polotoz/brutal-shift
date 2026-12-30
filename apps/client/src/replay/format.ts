import {
  decodeEffects,
  MAP_IDS,
  NETWORK,
  operatorOfSeat,
  parseMode,
  parseMutators,
  parseOperator,
  WEAPON_IDS,
  type Effect,
  type FlagSnapshot,
  type MatchPhase,
  type MutatorId,
  type PlayerSnapshot,
  type RoomMessages,
  type RoomRules,
  type RoomSnapshot,
} from '@brutal-shift/shared'

/*
 * A recorded match: a header, then what the server told everyone, in order. Snapshots are rounded to
 * the centimeter, which takes about 10 KB per second with twelve players before compression.
 *
 * Files travel between people: `readReplay` accepts nothing it has not checked.
 */

const MAGIC = 0x42535250
/** Increase it whenever old recordings can no longer be read. */
const VERSION = 1
const HEADER_BYTES = 7
const RECORD_BYTES = 3
const RECORD = { roster: 0, snapshot: 1, effects: 2, kill: 3, flag: 4 } as const
const PHASES: readonly MatchPhase[] = ['waiting', 'countdown', 'playing', 'overtime', 'finished']
const SNAPSHOT_BYTES = 16
const PLAYER_BYTES = 27
const FLAG_BYTES = 8
const EFFECT_BYTES = 30
/** Positions and speeds are in centimeters, angles in fractions of π. */
const CENTIMETERS = 100
const ANGLE = 32767 / Math.PI
const GROUNDED = 1
const ALIVE = 2
const CONNECTED = 4
/** An hour: no match lasts that long. */
const MAX_FRAMES = 3600 * NETWORK.snapshotRate

export interface ReplayHeader extends Pick<
  RoomRules,
  'mode' | 'map' | 'friendlyFire' | 'respawnDelay' | 'mutators'
> {
  /** End of the match, milliseconds since 1970. */
  at: number
}

/** What stays the same from one snapshot to the next. */
type Identity = Pick<PlayerSnapshot, 'name' | 'seat' | 'team' | 'operator' | 'isBot'> & { id: string }
export type ReplayEvent =
  { effects: Effect[] } | { kill: RoomMessages['kill'] } | { flag: RoomMessages['flag'] }

interface Frame {
  step: number
  roster: readonly Identity[]
  snapshot: DataView
  events: ReplayEvent[]
}

export interface Replay {
  header: ReplayHeader
  frames: readonly Frame[]
}

export class ReplayError extends Error {}

// --- Writing ---

const text = new TextEncoder()
const toRecord = (type: number, content: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(RECORD_BYTES + content.length)
  bytes[0] = type
  new DataView(bytes.buffer).setUint16(1, content.length)
  bytes.set(content, RECORD_BYTES)
  return bytes
}

const identify = ([id, { name, seat, team, operator, isBot }]: [string, PlayerSnapshot]): Identity => ({
  id,
  name,
  seat,
  team,
  operator,
  isBot,
})
export const writeRoster = (state: RoomSnapshot): string =>
  JSON.stringify([...state.players].map((entry) => identify(entry)))
export const rosterRecord = (roster: string): Uint8Array => toRecord(RECORD.roster, text.encode(roster))
export const effectsRecord = (bytes: Uint8Array): Uint8Array => toRecord(RECORD.effects, bytes)
export const killRecord = (kill: RoomMessages['kill']): Uint8Array =>
  toRecord(RECORD.kill, text.encode(JSON.stringify(kill)))
export const flagRecord = (flag: RoomMessages['flag']): Uint8Array =>
  toRecord(RECORD.flag, text.encode(JSON.stringify(flag)))

const short = (value: number): number => Math.max(-32768, Math.min(32767, Math.round(value)))

export function snapshotRecord(state: RoomSnapshot): Uint8Array {
  const items = [...state.itemsAvailable]
  const flags = [...state.flags]
  const variable = items.length + flags.length * FLAG_BYTES + state.players.size * PLAYER_BYTES
  const view = new DataView(new ArrayBuffer(SNAPSHOT_BYTES + variable))
  view.setUint32(0, state.step)
  view.setUint8(4, PHASES.indexOf(state.phase))
  view.setUint32(5, state.endsAt)
  view.setInt16(9, state.teamScores[0] ?? 0)
  view.setInt16(11, state.teamScores[1] ?? 0)
  view.setUint8(13, items.length)
  view.setUint8(14, state.players.size)
  view.setUint8(15, flags.length)
  items.forEach((isAvailable, i) => view.setUint8(SNAPSHOT_BYTES + i, Number(isAvailable)))
  let at = SNAPSHOT_BYTES + items.length
  for (const { isHome, carrier, x, y, z } of flags) {
    view.setUint8(at, Number(isHome))
    view.setInt8(at + 1, carrier)
    ;[x, y, z].forEach((value, i) => view.setInt16(at + 2 + i * 2, short(value * CENTIMETERS)))
    at += FLAG_BYTES
  }
  for (const player of state.players.values()) {
    const { x, y, z, velocityX, velocityY, velocityZ, yaw, pitch } = player
    const lengths = [x, y, z, velocityX, velocityY, velocityZ]
    lengths.forEach((value, i) => view.setInt16(at + i * 2, short(value * CENTIMETERS)))
    view.setInt16(at + 12, short(Math.atan2(Math.sin(yaw), Math.cos(yaw)) * ANGLE))
    view.setInt16(at + 14, short(pitch * ANGLE))
    const signs =
      (player.grounded ? GROUNDED : 0) | (player.alive ? ALIVE : 0) | (player.connected ? CONNECTED : 0)
    view.setUint8(at + 16, signs)
    view.setUint8(at + 17, player.weapon)
    view.setInt16(at + 18, player.frags)
    view.setUint16(at + 20, player.deaths)
    view.setUint16(at + 22, player.assists)
    view.setUint16(at + 24, player.ping)
    view.setUint8(at + 26, player.captures)
    at += PLAYER_BYTES
  }
  return toRecord(RECORD.snapshot, new Uint8Array(view.buffer))
}

/** Puts records together, in the order in which they were made. */
export function writeReplay(header: ReplayHeader, records: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const description = text.encode(JSON.stringify(header))
  const size = records.reduce((sum, { length }) => sum + length, HEADER_BYTES + description.length)
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, MAGIC)
  view.setUint8(4, VERSION)
  view.setUint16(5, description.length)
  bytes.set(description, HEADER_BYTES)
  let at = HEADER_BYTES + description.length
  for (const record of records) {
    bytes.set(record, at)
    at += record.length
  }
  return bytes
}

// --- Reading ---

const check: (condition: boolean) => asserts condition = (condition) => {
  if (!condition) throw new ReplayError('This file is not a valid replay.')
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const isWhole = (value: unknown, below: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < below

function readJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown
  } catch (error) {
    throw new ReplayError('This file is not a valid replay.', { cause: error })
  }
}

function readHeader(value: unknown): ReplayHeader {
  check(isRecord(value))
  const mode = parseMode(value.mode)
  const map = MAP_IDS.find((id) => id === value.map)
  const mutators: MutatorId[] | null = parseMutators(value.mutators)
  const { friendlyFire, respawnDelay, at } = value
  check(mode !== null && map !== undefined && mutators !== null)
  check(typeof friendlyFire === 'boolean' && typeof respawnDelay === 'number' && typeof at === 'number')
  check(respawnDelay >= 0 && respawnDelay <= 60 && Math.abs(at) <= 8.64e15)
  return { mode, map, mutators, friendlyFire, respawnDelay, at }
}

const isShortText = (value: unknown): value is string => typeof value === 'string' && value.length <= 64

function readRoster(value: unknown): Identity[] {
  check(Array.isArray(value) && value.length <= NETWORK.maxPlayers)
  const roster = value.map((entry: unknown): Identity => {
    check(isRecord(entry))
    const { id, name, seat, team, isBot } = entry
    check(isShortText(id) && isShortText(name) && isWhole(seat, 256) && isWhole(team, 2))
    // Recordings made before players could choose have none.
    const operator = parseOperator(entry.operator) ?? operatorOfSeat(seat)
    return { id, name, seat, team, operator, isBot: isBot === true }
  })
  check(new Set(roster.map(({ id }) => id)).size === roster.length)
  return roster
}

function readKill(value: unknown): RoomMessages['kill'] {
  check(isRecord(value))
  const { killer, victim } = value
  const weapon = WEAPON_IDS.find((id) => id === value.weapon) ?? null
  check(isShortText(killer) && isShortText(victim) && (weapon !== null || value.weapon === null))
  return { killer, victim, weapon }
}

function readFlag(value: unknown): RoomMessages['flag'] {
  check(isRecord(value))
  const { team, by } = value
  const event = (['taken', 'dropped', 'returned', 'captured'] as const).find((id) => id === value.event)
  check(event !== undefined && (team === 0 || team === 1) && (by === null || isShortText(by)))
  return { event, team, by }
}

function readEffects(bytes: Uint8Array): Effect[] {
  check(bytes.length % EFFECT_BYTES === 0)
  const effects = decodeEffects(bytes)
  for (const { weapon, position, ...effect } of effects) {
    const turns = effect.type === 'shot' ? [effect.yaw, effect.pitch] : []
    const normal = effect.type === 'explosion' && effect.normal ? Object.values(effect.normal) : []
    check(WEAPON_IDS.includes(weapon))
    check([...Object.values(position), ...turns, ...normal].every((value) => Number.isFinite(value)))
  }
  return effects
}

function checkSnapshot(view: DataView, players: number): void {
  check(view.byteLength >= SNAPSHOT_BYTES && view.getUint8(14) === players)
  const flags = view.getUint8(15)
  check(flags === 0 || flags === 2)
  check(view.byteLength === SNAPSHOT_BYTES + view.getUint8(13) + flags * FLAG_BYTES + players * PLAYER_BYTES)
  check(view.getUint8(4) < PHASES.length)
  for (let i = 0; i < players; i++)
    check(view.getUint8(view.byteLength - (i + 1) * PLAYER_BYTES + 17) < WEAPON_IDS.length)
}

/** Throws a ReplayError unless everything makes sense. */
export function readReplay(bytes: Uint8Array): Replay {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  check(bytes.length > HEADER_BYTES && view.getUint32(0) === MAGIC)
  if (view.getUint8(4) !== VERSION)
    throw new ReplayError('This replay was recorded with another version of the game.')
  let at = HEADER_BYTES + view.getUint16(5)
  const header = readHeader(readJson(bytes.subarray(HEADER_BYTES, at)))
  const frames: Frame[] = []
  let roster: readonly Identity[] = []
  while (at < bytes.length) {
    check(at + RECORD_BYTES <= bytes.length)
    const type = view.getUint8(at)
    const start = at + RECORD_BYTES
    const end = start + view.getUint16(at + 1)
    check(end <= bytes.length)
    const content = bytes.subarray(start, end)
    const last = frames.at(-1)
    if (type === RECORD.roster) roster = readRoster(readJson(content))
    else if (type === RECORD.snapshot) {
      const snapshot = new DataView(content.buffer, content.byteOffset, content.length)
      checkSnapshot(snapshot, roster.length)
      const step = snapshot.getUint32(0)
      check((!last || step > last.step) && frames.length < MAX_FRAMES)
      frames.push({ step, roster, snapshot, events: [] })
    } else {
      check(last !== undefined)
      if (type === RECORD.effects) last.events.push({ effects: readEffects(content) })
      else if (type === RECORD.kill) last.events.push({ kill: readKill(readJson(content)) })
      else if (type === RECORD.flag) last.events.push({ flag: readFlag(readJson(content)) })
      else check(false)
    }
    at = end
  }
  check(frames.length > 1)
  return { header, frames }
}

/** The room as it was in this frame. */
export function snapshotOf(
  { mode, map, friendlyFire, respawnDelay, mutators }: ReplayHeader,
  { step, roster, snapshot: view }: Frame,
): RoomSnapshot {
  const items = view.getUint8(13)
  const flags = Array.from({ length: view.getUint8(15) }, (_, i): FlagSnapshot => {
    const at = SNAPSHOT_BYTES + items + i * FLAG_BYTES
    const length = (index: number) => view.getInt16(at + 2 + index * 2) / CENTIMETERS
    return {
      isHome: view.getUint8(at) > 0,
      carrier: view.getInt8(at + 1),
      x: length(0),
      y: length(1),
      z: length(2),
    }
  })
  const players = roster.map(({ id, ...identity }, i): [string, PlayerSnapshot] => {
    const at = SNAPSHOT_BYTES + items + flags.length * FLAG_BYTES + i * PLAYER_BYTES
    const length = (index: number) => view.getInt16(at + index * 2) / CENTIMETERS
    const signs = view.getUint8(at + 16)
    const player = {
      ...identity,
      x: length(0),
      y: length(1),
      z: length(2),
      velocityX: length(3),
      velocityY: length(4),
      velocityZ: length(5),
      yaw: view.getInt16(at + 12) / ANGLE,
      pitch: view.getInt16(at + 14) / ANGLE,
      grounded: (signs & GROUNDED) > 0,
      alive: (signs & ALIVE) > 0,
      connected: (signs & CONNECTED) > 0,
      weapon: view.getUint8(at + 17),
      frags: view.getInt16(at + 18),
      deaths: view.getUint16(at + 20),
      assists: view.getUint16(at + 22),
      ping: view.getUint16(at + 24),
      captures: view.getUint8(at + 26),
    }
    return [id, player]
  })
  return {
    mode,
    map,
    friendlyFire,
    respawnDelay,
    mutators,
    step,
    phase: PHASES[view.getUint8(4)]!,
    endsAt: view.getUint32(5),
    winner: '',
    teamScores: [view.getInt16(9), view.getInt16(11)],
    flags,
    itemsAvailable: Array.from({ length: items }, (_, i) => view.getUint8(SNAPSHOT_BYTES + i) > 0),
    spectators: 0,
    players: new Map(players),
  }
}
