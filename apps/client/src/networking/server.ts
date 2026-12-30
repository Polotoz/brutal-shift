import {
  cleanNickname,
  decodeStatus,
  parseRoomCode,
  ROOM_FULL,
  ROOM_NAME,
  STATUS_MESSAGE,
  type ModeId,
  type RoomRules,
  type RoomSnapshot,
  type Status,
} from '@brutal-shift/shared'
import { Client, type Room } from '@colyseus/sdk'
import type { Settings } from '../settings/settings.ts'

export type ArenaRoom = Room<unknown, RoomSnapshot>

export interface ArenaConnection {
  room: ArenaRoom
  /** Situation of the local player on arrival. */
  status: Status
}

/** Any open match of this mode, a new private room, or the room with this code. */
export type Destination = { mode: ModeId } | { rules: RoomRules } | { code: string }

/** Several people may be sent to the last free seat at once. The others look for another match. */
const ATTEMPTS = 3

/** While developing, `?server=http://localhost:2568` goes through `pnpm dev:network`. */
const override = import.meta.env.DEV ? new URLSearchParams(location.search).get('server') : null
const configured = override ?? import.meta.env.VITE_SERVER_URL ?? 'http://localhost:2567'
/** `/` means the site itself, which is how the production image works. */
export const SERVER_URL = new URL(configured, location.origin).href.replace(/\/$/, '')

/** Where the others find the game hosted by `pnpm lan`. Its host may well be on `localhost`. */
export const LAN_ADDRESS: string | undefined = import.meta.env.VITE_LAN_ADDRESS

/** What went wrong, in words for the player. */
export class ConnectionError extends Error {}

const FIRST_STATE_MILLISECONDS = 5000

/** Resolves once the arena is known. `token` is that of an account, if any. */
export async function connect(
  { nickname, operator }: Pick<Settings, 'nickname' | 'operator'>,
  token: string | null,
  to: Destination,
): Promise<ArenaConnection> {
  const options = { nickname: cleanNickname(nickname), operator, ...(token && { token }) }
  const room = await enter((client) => {
    if ('mode' in to) return client.joinOrCreate(ROOM_NAME, { ...options, mode: to.mode })
    if ('rules' in to) return client.create(ROOM_NAME, { ...options, rules: to.rules, isPrivate: true })
    return client.joinById(to.code, options)
  }, to)
  const status = new Promise<Status>((resolve) => {
    const stop = room.onMessage(STATUS_MESSAGE, (bytes: Uint8Array) => {
      stop()
      resolve(decodeStatus(bytes))
    })
  })
  const [arrival] = await inTime(room, Promise.all([status, firstState(room)]))
  return { room, status: arrival }
}

/** Enters a room without playing. */
export async function watch(code: string): Promise<ArenaRoom> {
  const room = await enter((client) => client.joinById(code, { watch: true }), { code })
  await inTime(room, firstState(room))
  return room
}

/** Leaves a room whose end no longer matters. */
export function leaveQuietly(room: ArenaRoom): void {
  room.removeAllListeners()
  // What still arrives before the end is of no use.
  room.onMessage('*', () => undefined)
  void room.leave()
}

async function enter(
  ask: (client: Client) => Promise<ArenaRoom>,
  to: Destination,
  attempt = 1,
): Promise<ArenaRoom> {
  try {
    const room = await ask(new Client(SERVER_URL))
    // Loading the map takes a moment, during which what happens in the room does not matter.
    room.onMessage('*', () => undefined)
    return room
  } catch (error) {
    // The server answered if there is a code. It only refuses unknown and full rooms, and impatient people.
    const code = error instanceof Error && 'code' in error ? Number(error.code) : 0
    if (code === ROOM_FULL && 'mode' in to && attempt < ATTEMPTS) return enter(ask, to, attempt + 1)
    console.warn('Could not enter the room.', error)
    throw new ConnectionError(describeRefusal(code, to), { cause: error })
  }
}

function describeRefusal(code: number, to: Destination): string {
  if (!(code > 0)) return 'The server does not answer.'
  if (code === 429) return 'Too many attempts. Wait a minute.'
  if (!('code' in to)) return 'The server is full.'
  return code === ROOM_FULL
    ? `Room ${to.code} is full. You may still watch it.`
    : `Room ${to.code} does not exist.`
}

const firstState = (room: ArenaRoom): Promise<void> =>
  new Promise((resolve) => room.onStateChange.once(() => resolve()))

function inTime<T>(room: ArenaRoom, answer: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      void room.leave()
      reject(new ConnectionError('The room does not answer.'))
    }, FIRST_STATE_MILLISECONDS)
    void answer.then((value) => {
      clearTimeout(timer)
      resolve(value)
    })
  })
}

/** The code is after `#`, which browsers never send to the web server. */
export const inviteLink = (code: string): string =>
  `${LAN_ADDRESS ?? location.origin + location.pathname}#${code}`
export const invitedTo = (): string | null => parseRoomCode(location.hash.slice(1))
