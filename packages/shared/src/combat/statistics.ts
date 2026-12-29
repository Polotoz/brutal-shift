import { WEAPON_IDS, type WeaponId } from '../configuration/weapons.ts'
import type { CombatEvent } from './combat.ts'

export interface WeaponRecord {
  /** Pulls of the trigger. */
  fired: number
  /** Shots that hurt at least one target or opponent. */
  hits: number
  damage: number
  destroyed: number
}

export type WeaponRecords = Record<WeaponId, WeaponRecord>

export const createWeaponRecords = (): WeaponRecords =>
  Object.fromEntries(
    WEAPON_IDS.map((id): [WeaponId, WeaponRecord] => [id, { fired: 0, hits: 0, damage: 0, destroyed: 0 }]),
  ) as WeaponRecords

/** Results of a session, one record per weapon. */
export class CombatStatistics {
  weapons = createWeaponRecords()
  deaths = 0
  /** Seconds played. */
  time = 0

  get destroyed(): number {
    return WEAPON_IDS.reduce((sum, id) => sum + this.weapons[id].destroyed, 0)
  }

  reset(): void {
    this.weapons = createWeaponRecords()
    this.deaths = 0
    this.time = 0
  }

  /** `events` are those of one tick. */
  record(events: readonly CombatEvent[], dt: number): void {
    this.time += dt
    const landed = new Set<WeaponId>()
    for (const event of events) {
      if (event.type === 'fired') this.weapons[event.weapon].fired++
      if (event.type !== 'targetHit' && event.type !== 'playerHit') continue
      const record = this.weapons[event.weapon]
      record.damage += event.damage
      if (event.type === 'targetHit' ? event.destroyed : event.killed) record.destroyed++
      landed.add(event.weapon)
    }
    // An explosion hurting two targets is still one successful shot.
    for (const weapon of landed) this.weapons[weapon].hits++
  }
}
