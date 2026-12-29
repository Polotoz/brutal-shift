import type { RespawnRule } from '../configuration/match.ts'
import type { PlayerCommand } from './combat.ts'

/** Decides when a dead player comes back. */
export class Revival {
  /** Seconds since death. */
  deadFor = 0
  /** Fire or jump must be released after death before they can mean "come back". */
  private released = false
  private readonly rule: RespawnRule

  constructor(rule: RespawnRule) {
    this.rule = rule
  }

  /** Returns true when the player must be put back on a spawn point. */
  tick({ fire, jump }: PlayerCommand, dt: number): boolean {
    this.deadFor += dt
    const asks = fire || jump
    if (!asks) this.released = true
    const { earliest, automatic } = this.rule
    return this.deadFor >= automatic || (this.deadFor >= earliest && asks && this.released)
  }
}
