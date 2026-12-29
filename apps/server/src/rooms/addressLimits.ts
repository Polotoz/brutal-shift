import { RateLimit } from './rateLimit.ts'

/** People behind one address, for instance a school or an office. */
const MAX_PLAYERS = 24
/** Rooms looked for or created by one address. */
const MAX_REQUESTS = 40
/** The computer of the server itself, while developing. A proxy must say who it speaks for. */
const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

/** Keeps one visitor from using up the server. Counts what each address does. */
export class AddressLimits {
  private readonly players = new Map<string, number>()
  private readonly requests = new RateLimit(MAX_REQUESTS)

  /** Counts a request. Returns false when this address must wait. */
  allows(address: string, now: number): boolean {
    if (LOCAL.has(address)) return true
    return this.requests.allows(address, now) && (this.players.get(address) ?? 0) < MAX_PLAYERS
  }

  enter(address: string): void {
    this.players.set(address, (this.players.get(address) ?? 0) + 1)
  }

  leave(address: string): void {
    const left = (this.players.get(address) ?? 0) - 1
    if (left > 0) this.players.set(address, left)
    else this.players.delete(address)
  }
}
