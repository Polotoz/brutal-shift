import type { PlayerCommand } from '../combat/combat.ts'
import type { MatchPhase, RoomRules, Score } from '../configuration/match.ts'
import { SIMULATION } from '../configuration/simulation.ts'
import { WEAPON_IDS } from '../configuration/weapons.ts'

/*
 * Contract between the client and the server. See docs/NETWORKING.md.
 */

export const ROOM_NAME = 'arena'
/** Refusal of a room that exists, but has no free seat. */
export const ROOM_FULL = 4409
/** What a player does during one tick. The number identifies it in the replies of the server. */
export interface Command extends PlayerCommand {
  sequence: number
  /** Server time at which the other players were displayed, seconds. */
  seenAt: number
}

/** Public state of a player, as sent by the server. */
export interface PlayerSnapshot extends Score {
  name: string
  /** Seat number from 0, which gives the player a color. */
  seat: number
  /** Index in TEAMS. Always 0 without teams. */
  team: number
  /** What the others see. Changes nothing else. */
  operator: OperatorId
  connected: boolean
  /** Played by the server. */
  isBot: boolean
  x: number
  y: number
  z: number
  velocityX: number
  velocityY: number
  velocityZ: number
  grounded: boolean
  yaw: number
  pitch: number
  /** Index in WEAPON_IDS. */
  weapon: number
  alive: boolean
  /** Milliseconds, as measured by the player. */
  ping: number
}

/** Public state of a flag, in the order of TEAMS. */
export interface FlagSnapshot {
  isHome: boolean
  /** Seat of who carries it, -1 for nobody. */
  carrier: number
  /** Where it stands or lies. Means nothing while it is carried. */
  x: number
  y: number
  z: number
}

export interface RoomSnapshot extends Pick<RoomRules, 'mode' | 'map' | 'friendlyFire' | 'respawnDelay'> {
  /** Steps run by the server since the room was created. */
  step: number
  phase: MatchPhase
  /** Step at which the phase ends, 0 when it depends on something else. */
  endsAt: number
  /** Session or team number of the winner of the last match, or an empty text. */
  winner: string
  /** Frags of both teams, or their captures when there are flags. */
  teamScores: ArrayLike<number>
  /** Empty in modes without flags. */
  flags: Iterable<FlagSnapshot>
  /** In the order of the map. */
  itemsAvailable: Iterable<boolean>
  /** See MUTATOR_IDS. */
  mutators: Iterable<string>
  /** How many people are watching. */
  spectators: number
  players: ReadonlyMap<string, PlayerSnapshot>
}

const HEADER_BYTES = 6
const COMMAND_BYTES = 14
/** Server times travel as whole numbers of this fraction of a second. */
const TIME_UNIT = 1 / 4096
/** A client never simulates more ticks than this per frame. */
export const MAX_COMMANDS_PER_MESSAGE = SIMULATION.maxCatchUpSteps + 1
const FORWARD = 1
const BACKWARD = 2
const RIGHT = 4
const LEFT = 8
const JUMP = 16
const FIRE = 32

/**
 * Limits a command to what a message can carry. Client and server must simulate exactly the same
 * values: apply it before predicting.
 */
export const quantizeCommand = (command: Command): Command => ({
  sequence: command.sequence,
  forward: Math.sign(command.forward),
  right: Math.sign(command.right),
  jump: command.jump,
  yaw: Math.fround(command.yaw),
  pitch: Math.fround(command.pitch),
  fire: command.fire,
  weapon: command.weapon,
  seenAt: Math.max(0, Math.round(command.seenAt / TIME_UNIT) * TIME_UNIT),
})

/** `commands` must have consecutive sequence numbers. `ping` is in milliseconds. */
export function encodeCommands(commands: readonly Command[], ping: number): Uint8Array {
  const view = new DataView(new ArrayBuffer(HEADER_BYTES + commands.length * COMMAND_BYTES))
  view.setUint32(0, commands[0]?.sequence ?? 0)
  view.setUint16(4, Math.min(0xffff, Math.round(ping)))
  commands.forEach(({ forward, right, jump, fire, weapon, yaw, pitch, seenAt }, i) => {
    const at = HEADER_BYTES + i * COMMAND_BYTES
    const keys =
      (forward > 0 ? FORWARD : forward < 0 ? BACKWARD : 0) |
      (right > 0 ? RIGHT : right < 0 ? LEFT : 0) |
      (jump ? JUMP : 0) |
      (fire ? FIRE : 0)
    view.setUint8(at, keys)
    // 0 for no weapon.
    view.setUint8(at + 1, weapon ? WEAPON_IDS.indexOf(weapon) + 1 : 0)
    view.setFloat32(at + 2, yaw)
    view.setFloat32(at + 6, pitch)
    view.setUint32(at + 10, Math.round(seenAt / TIME_UNIT))
  })
  return new Uint8Array(view.buffer)
}

/** Reads a message from an untrusted client. Returns null unless it is entirely valid. */
export function decodeCommands(bytes: Uint8Array): { commands: Command[]; ping: number } | null {
  const count = (bytes.byteLength - HEADER_BYTES) / COMMAND_BYTES
  if (!Number.isInteger(count) || count < 1 || count > MAX_COMMANDS_PER_MESSAGE) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const first = view.getUint32(0)
  const commands: Command[] = []
  for (let i = 0; i < count; i++) {
    const at = HEADER_BYTES + i * COMMAND_BYTES
    const keys = view.getUint8(at)
    const weapon = view.getUint8(at + 1)
    const yaw = view.getFloat32(at + 2)
    const pitch = view.getFloat32(at + 6)
    if (keys >= FIRE * 2 || weapon > WEAPON_IDS.length) return null
    if (!Number.isFinite(yaw) || !(Math.abs(pitch) <= Math.PI / 2)) return null
    commands.push({
      sequence: first + i,
      forward: Number((keys & FORWARD) > 0) - Number((keys & BACKWARD) > 0),
      right: Number((keys & RIGHT) > 0) - Number((keys & LEFT) > 0),
      jump: (keys & JUMP) > 0,
      fire: (keys & FIRE) > 0,
      weapon: WEAPON_IDS[weapon - 1] ?? null,
      yaw,
      pitch,
      seenAt: view.getUint32(at + 10) * TIME_UNIT,
    })
  }
  return { commands, ping: view.getUint16(4) }
}

/** Without the characters that look alike. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 5

/** `random` returns an integer from 0 to its argument, excluded. */
export const createRoomCode = (random: (below: number) => number): string =>
  Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[random(CODE_ALPHABET.length)]).join('')

/** Reads a room code as typed by someone. Returns null when it cannot be one. */
export function parseRoomCode(text: string): string | null {
  const code = text.trim().toUpperCase()
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null
}

export const MAX_NICKNAME_LENGTH = 16

export const OPERATOR_IDS = ['foreman', 'diver', 'lampman'] as const
export type OperatorId = (typeof OPERATOR_IDS)[number]

/** Null for anything else than an operator, which a client may send. */
export const parseOperator = (value: unknown): OperatorId | null =>
  OPERATOR_IDS.find((id) => id === value) ?? null

/** For whoever has no preference. */
export const operatorOfSeat = (seat: number): OperatorId => OPERATOR_IDS[seat % OPERATOR_IDS.length]!

/** Makes a displayable name out of anything a client may send. */
export function cleanNickname(value: unknown): string {
  if (typeof value !== 'string') return 'OPERATOR'
  // Control, invisible and direction-changing characters could break or imitate other names.
  const visible = value.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim()
  return [...visible].slice(0, MAX_NICKNAME_LENGTH).join('') || 'OPERATOR'
}
