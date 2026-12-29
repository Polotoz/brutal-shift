import { FLAGS, vec3, type Level, type RoomMessages, type Team, type Vec3 } from '@brutal-shift/shared'
import type { ArenaPlayer } from './arenaGame.ts'

export type FlagEvent = Omit<RoomMessages['flag'], 'by'> & { by: ArenaPlayer | null }

export interface Flag {
  readonly team: Team
  readonly home: Vec3
  /** On the floor, or at the feet of the carrier. */
  position: Vec3
  isHome: boolean
  carrier: ArenaPlayer | null
  /** Life during which the carrier took it: coming back somewhere else loses it. */
  life: number
  /** Server time, seconds. */
  droppedAt: number
}

/** Both flags of a match: who takes them, drops them, brings them back. */
export class Flags {
  readonly all: readonly [Flag, Flag]
  private readonly level: Level

  constructor(level: Level) {
    const { flags } = level.map
    if (!flags) throw new Error(`${level.map.name} has no flags.`)
    this.level = level
    const [first, second] = flags
    this.all = [createFlag(0, vec3(...first)), createFlag(1, vec3(...second))]
  }

  reset(): void {
    this.all.forEach(sendHome)
  }

  /** The flag this player is carrying. */
  carriedBy(player: ArenaPlayer): Flag | null {
    return this.all.find(({ carrier }) => carrier === player) ?? null
  }

  /** Call it on every step of a match. `time` in seconds. */
  advance(time: number, players: ReadonlyMap<string, ArenaPlayer>): FlagEvent[] {
    const events: FlagEvent[] = []
    for (const flag of this.all) {
      const { carrier, team } = flag
      if (carrier) {
        const isAlive = players.has(carrier.combatant.id) && !carrier.revival && carrier.spawns === flag.life
        // Follows the carrier, so that it falls from the last place where they were alive.
        if (isAlive) flag.position = { ...carrier.combatant.player.position }
        else events.push({ event: this.drop(flag, time) ? 'dropped' : 'returned', team, by: carrier })
      } else if (!flag.isHome && time - flag.droppedAt > FLAGS.returnSeconds) {
        sendHome(flag)
        events.push({ event: 'returned', team, by: null })
      }
    }
    for (const player of players.values()) if (!player.revival) this.touch(player, events)
    return events
  }

  private touch(player: ArenaPlayer, events: FlagEvent[]): void {
    const own = this.all[player.team]
    const other = this.all[player.team === 0 ? 1 : 0]
    const { position } = player.combatant.player
    if (!own.isHome && !own.carrier && isNear(position, own.position)) {
      sendHome(own)
      events.push({ event: 'returned', team: own.team, by: player })
    }
    if (!other.carrier && isNear(position, other.position)) {
      Object.assign(other, { carrier: player, life: player.spawns, isHome: false })
      events.push({ event: 'taken', team: other.team, by: player })
    }
    if (other.carrier === player && own.isHome && isNear(position, own.home)) {
      sendHome(other)
      events.push({ event: 'captured', team: other.team, by: player })
    }
  }

  /** On the floor below. Returns false when there is none, which sends the flag home. */
  private drop(flag: Flag, time: number): boolean {
    const { x, y, z } = flag.position
    const floor = this.level.world.castRay(vec3(x, y + 0.5, z), vec3(0, -1, 0), 50)
    if (!floor) {
      sendHome(flag)
      return false
    }
    Object.assign(flag, { carrier: null, position: vec3(x, y + 0.5 - floor.distance, z), droppedAt: time })
    return true
  }
}

const createFlag = (team: Team, home: Vec3): Flag => ({
  team,
  home,
  position: { ...home },
  isHome: true,
  carrier: null,
  life: 0,
  droppedAt: 0,
})

function sendHome(flag: Flag): void {
  Object.assign(flag, { position: { ...flag.home }, isHome: true, carrier: null })
}

/** Everyone is at most 1.8 m tall. */
const isNear = (feet: Vec3, flag: Vec3): boolean =>
  Math.hypot(feet.x - flag.x, feet.z - flag.z) < FLAGS.reach && Math.abs(feet.y - flag.y) < 1.8
