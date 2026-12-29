import type { RoomMessages, RoomSnapshot } from '@brutal-shift/shared'
import {
  effectsRecord,
  flagRecord,
  killRecord,
  rosterRecord,
  snapshotRecord,
  writeReplay,
  writeRoster,
  type ReplayHeader,
} from './format.ts'

/** Half an hour with twelve players. An overtime may never end. */
const MAX_BYTES = 24_000_000

/** Keeps the match being played in memory, from its start or from the arrival of the player. */
export class Recorder {
  private records: Uint8Array[] = []
  private size = 0
  private roster = ''
  private wasLive = false
  private header: Omit<ReplayHeader, 'at'> | null = null

  /** Call it for each snapshot. */
  snapshot(state: RoomSnapshot): void {
    const isLive = state.phase === 'playing' || state.phase === 'overtime'
    if (isLive && !this.wasLive) this.start(state)
    this.wasLive = isLive
    if (!isLive) return
    const roster = writeRoster(state)
    if (roster !== this.roster) this.add(rosterRecord((this.roster = roster)))
    this.add(snapshotRecord(state))
  }

  /** A message with the shots and explosions of a step. */
  effects(bytes: Uint8Array): void {
    if (this.wasLive) this.add(effectsRecord(bytes))
  }

  kill(kill: RoomMessages['kill']): void {
    if (this.wasLive) this.add(killRecord(kill))
  }

  flag(flag: RoomMessages['flag']): void {
    if (this.wasLive) this.add(flagRecord(flag))
  }

  /** The last match, or null when nothing of it was seen. */
  finish(at: number): Uint8Array<ArrayBuffer> | null {
    return this.header && writeReplay({ ...this.header, at }, this.records)
  }

  private start({ mode, map, friendlyFire, respawnDelay, mutators }: RoomSnapshot): void {
    this.records = []
    this.size = 0
    this.roster = ''
    const names = [...mutators] as ReplayHeader['mutators']
    this.header = { mode, map, friendlyFire, respawnDelay, mutators: names }
  }

  private add(record: Uint8Array): void {
    if (this.size > MAX_BYTES) return
    this.size += record.length
    this.records.push(record)
  }
}
