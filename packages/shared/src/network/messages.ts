import type { Fighter } from '../combat/fighter.ts'
import type { WeaponRecords } from '../combat/statistics.ts'
import type { ModeId, Score, Team } from '../configuration/match.ts'
import type { MapId } from '../maps/index.ts'
import { createFighter } from '../combat/fighter.ts'
import { WEAPON_IDS, type WeaponId } from '../configuration/weapons.ts'
import type { PlayerState } from '../movement/state.ts'
import { vec3, type Vec3 } from '../types/vec3.ts'

/*
 * What the server says besides the public state of the room. Frequent messages are binary.
 */

/** From client to server, see `encodeCommands`. */
export const COMMANDS_MESSAGE = 'commands'
/** See `encodeStatus`. Sent to one player. */
export const STATUS_MESSAGE = 'status'
/** See `encodeEffects`. Sent to everyone. */
export const EFFECTS_MESSAGE = 'effects'

/** What someone did in a match, sent when it ends. */
export interface MatchReport extends Score {
  mode: ModeId
  map: MapId
  won: boolean
  /** From 1, among everyone whatever the team. */
  rank: number
  /** People and bots at the end. */
  players: number
  bots: number
  /** Seconds in the match, which may have started before. */
  seconds: number
  weapons: WeaponRecords
}

/** Rare messages, sent as they are. */
export interface RoomMessages {
  /** To whoever fired. */
  hit: { damage: number; killed: boolean }
  /** To the victim: where it came from. */
  hurt: Vec3
  /** To everyone. The killer is the victim for an accident. Without a weapon, the pit did it. */
  kill: { killer: string; victim: string; weapon: WeaponId | null }
  /** To everyone: what happened to the flag of a team, and who did it. Nobody when it went back by itself. */
  flag: { event: 'taken' | 'dropped' | 'returned' | 'captured'; team: Team; by: string | null }
  /** To whoever took it: index in the items of the map. */
  collected: number
  /** To each person at the end of a match. */
  report: MatchReport
}

/** Everything a client needs to know about its own player. */
export interface Status {
  /** Last command taken into account. */
  acknowledged: number
  /** Changes each time the player is put on a spawn point, facing `spawnYaw`. */
  spawns: number
  spawnYaw: number
  player: PlayerState
  fighter: Fighter
}

const STATUS_BYTES = 4 + 4 + 4 + 9 * 4 + 1 + 2 + 1 + 1 + 1 + 1 + 4 + WEAPON_IDS.length
const GROUNDED = 1
const JUMP_HELD = 2
/** The other bits: up to 63 ticks. */
const LATE_JUMP_SHIFT = 2

export function encodeStatus({ acknowledged, spawns, spawnYaw, player, fighter }: Status): Uint8Array {
  const view = new DataView(new ArrayBuffer(STATUS_BYTES))
  view.setUint32(0, acknowledged)
  view.setUint32(4, spawns)
  const { position, velocity, groundNormal } = player
  const numbers = [spawnYaw, ...[position, velocity, groundNormal].flatMap(({ x, y, z }) => [x, y, z])]
  numbers.forEach((value, i) => view.setFloat32(8 + i * 4, value))
  const flags = (player.grounded ? GROUNDED : 0) | (player.jumpHeld ? JUMP_HELD : 0)
  view.setUint8(48, flags | (player.lateJump << LATE_JUMP_SHIFT))
  view.setInt16(49, fighter.health)
  view.setUint8(51, fighter.armor)
  view.setUint8(52, WEAPON_IDS.indexOf(fighter.weapon))
  // 0 for no weapon.
  view.setUint8(53, fighter.nextWeapon ? WEAPON_IDS.indexOf(fighter.nextWeapon) + 1 : 0)
  view.setUint8(
    54,
    WEAPON_IDS.reduce((bits, id, i) => bits | (fighter.owned[id] ? 1 << i : 0), 0),
  )
  view.setFloat32(55, fighter.cooldown)
  WEAPON_IDS.forEach((id, i) => view.setUint8(59 + i, fighter.ammo[id]))
  return new Uint8Array(view.buffer)
}

export function decodeStatus(bytes: Uint8Array): Status {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const number = (i: number) => view.getFloat32(8 + i * 4)
  const vector = (i: number) => vec3(number(i), number(i + 1), number(i + 2))
  const flags = view.getUint8(48)
  const fighter = createFighter()
  fighter.health = view.getInt16(49)
  fighter.armor = view.getUint8(51)
  fighter.weapon = WEAPON_IDS[view.getUint8(52)]!
  fighter.nextWeapon = WEAPON_IDS[view.getUint8(53) - 1] ?? null
  fighter.cooldown = view.getFloat32(55)
  WEAPON_IDS.forEach((id, i) => {
    fighter.owned[id] = (view.getUint8(54) & (1 << i)) > 0
    fighter.ammo[id] = view.getUint8(59 + i)
  })
  return {
    acknowledged: view.getUint32(0),
    spawns: view.getUint32(4),
    spawnYaw: number(0),
    player: {
      position: vector(1),
      velocity: vector(4),
      groundNormal: vector(7),
      grounded: (flags & GROUNDED) > 0,
      jumpHeld: (flags & JUMP_HELD) > 0,
      lateJump: flags >> LATE_JUMP_SHIFT,
    },
    fighter,
  }
}

/** Something everybody can see and hear. */
export type Effect = {
  /** Seat of the player who fired. */
  seat: number
  weapon: WeaponId
  /** Identifies the shot among those of this player. */
  id: number
  position: Vec3
} & (
  | /** Clients find out by themselves where it ends. */
    { type: 'shot'; yaw: number; pitch: number }
  | { type: 'explosion'; normal: Vec3 | null }
)

const EFFECT_BYTES = 30
const EXPLOSION = 128
const HAS_NORMAL = 64

export function encodeEffects(effects: readonly Effect[]): Uint8Array {
  const view = new DataView(new ArrayBuffer(effects.length * EFFECT_BYTES))
  effects.forEach((effect, i) => {
    const at = i * EFFECT_BYTES
    const { seat, weapon, id, position } = effect
    const isExplosion = effect.type === 'explosion'
    const details = isExplosion ? (effect.normal ?? vec3()) : vec3(effect.yaw, effect.pitch, 0)
    view.setUint8(at, seat)
    view.setUint8(
      at + 1,
      WEAPON_IDS.indexOf(weapon) |
        (isExplosion ? EXPLOSION : 0) |
        (isExplosion && effect.normal ? HAS_NORMAL : 0),
    )
    view.setUint32(at + 2, id)
    const numbers = [position.x, position.y, position.z, details.x, details.y, details.z]
    numbers.forEach((value, n) => view.setFloat32(at + 6 + n * 4, value))
  })
  return new Uint8Array(view.buffer)
}

export function decodeEffects(bytes: Uint8Array): Effect[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return Array.from({ length: bytes.byteLength / EFFECT_BYTES }, (_, i): Effect => {
    const at = i * EFFECT_BYTES
    const vector = (offset: number) =>
      vec3(view.getFloat32(at + offset), view.getFloat32(at + offset + 4), view.getFloat32(at + offset + 8))
    const kind = view.getUint8(at + 1)
    const details = vector(18)
    const common = {
      seat: view.getUint8(at),
      weapon: WEAPON_IDS[kind & 7]!,
      id: view.getUint32(at + 2),
      position: vector(6),
    }
    return kind & EXPLOSION
      ? { ...common, type: 'explosion', normal: kind & HAS_NORMAL ? details : null }
      : { ...common, type: 'shot', yaw: details.x, pitch: details.y }
  })
}
