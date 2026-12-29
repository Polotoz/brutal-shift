const WINDOW_MILLISECONDS = 60_000

/** Counts what each visitor asks for during a minute. */
export class RateLimit {
  private readonly most: number
  private counts = new Map<string, number>()
  private windowEnd = 0

  constructor(most: number) {
    this.most = most
  }

  /** Counts a request. Returns false when this visitor must wait. `now` in milliseconds. */
  allows(visitor: string, now: number): boolean {
    if (now >= this.windowEnd) {
      this.counts = new Map()
      this.windowEnd = now + WINDOW_MILLISECONDS
    }
    const count = (this.counts.get(visitor) ?? 0) + 1
    this.counts.set(visitor, count)
    return count <= this.most
  }
}

/** Only proxies give an address. Without HOST nor proxy, nobody but this computer can connect. */
export const addressOf = (given: string | undefined): string =>
  given ?? (process.env.HOST ? 'unknown' : '127.0.0.1')
