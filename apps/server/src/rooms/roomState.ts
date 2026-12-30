import type {
  MapId,
  MatchPhase,
  ModeId,
  OperatorId,
  PlayerSnapshot,
  RoomSnapshot,
} from '@brutal-shift/shared'
import { schema, t, type SchemaType } from '@colyseus/schema'

/*
 * State synchronized by Colyseus. After the first message, only what changed is sent. The client
 * reads it through the interfaces of the shared protocol, checked at the end of this file.
 */

export const PlayerRecord = schema(
  {
    name: t.string(),
    seat: t.uint8(),
    team: t.uint8(),
    operator: t.string<OperatorId>(),
    connected: t.boolean(),
    isBot: t.boolean(),
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    velocityX: t.float32(),
    velocityY: t.float32(),
    velocityZ: t.float32(),
    grounded: t.boolean(),
    yaw: t.float32(),
    pitch: t.float32(),
    weapon: t.uint8(),
    alive: t.boolean(),
    ping: t.uint16().default(0),
    frags: t.int16(),
    deaths: t.uint16(),
    assists: t.uint16(),
    captures: t.uint8(),
  },
  'PlayerRecord',
)
export type PlayerRecord = SchemaType<typeof PlayerRecord>

export const FlagRecord = schema(
  {
    isHome: t.boolean().default(true),
    carrier: t.int8().default(-1),
    x: t.float32().default(0),
    y: t.float32().default(0),
    z: t.float32().default(0),
  },
  'FlagRecord',
)

export const RoomState = schema(
  {
    mode: t.string<ModeId>().default('ffa'),
    map: t.string<MapId>().default('sector-09'),
    friendlyFire: t.boolean().default(false),
    respawnDelay: t.float32().default(0),
    step: t.uint32().default(0),
    phase: t.string<MatchPhase>().default('waiting'),
    endsAt: t.uint32().default(0),
    winner: t.string().default(''),
    teamScores: t.array('int16'),
    flags: t.array(FlagRecord),
    itemsAvailable: t.array('boolean'),
    mutators: t.array('string'),
    spectators: t.uint8().default(0),
    players: t.map(PlayerRecord),
  },
  'RoomState',
)
export type RoomState = SchemaType<typeof RoomState>

/** Fails to compile when the state no longer matches the protocol. */
export const asSnapshot = (state: RoomState): RoomSnapshot => state
export const asPlayerSnapshot = (player: PlayerRecord): PlayerSnapshot => player
