import { NETWORK, SIMULATION, type Command } from '@brutal-shift/shared'

export const TICKS_PER_STEP = SIMULATION.tickRate / NETWORK.serverRate
/**
 * Ticks a late client may catch up, 300 ms: a lost packet delays everything behind it by a round trip.
 * This is also all that someone cheating on time can gain.
 */
const MAX_CREDIT = 36
/** Clocks never agree exactly: 1% more ticks than real time keeps commands from piling up. */
const CLOCK_MARGIN = 1.01
/** Commands waiting beyond this are run twice as fast, as long as there is credit. */
const BACKLOG = 4
const MAX_WAITING = 48
/** Steps without any command before the player is simulated with released keys, 300 ms. */
const PATIENCE = 18

/**
 * Commands of one player waiting to be run, never faster than time goes: sending more of them does
 * not make anyone faster.
 */
export class CommandQueue {
  /** Last command taken out. */
  acknowledged = 0
  private waiting: Command[] = []
  private credit = MAX_CREDIT
  private silentSteps = 0

  receive(commands: readonly Command[]): void {
    const last = this.waiting.at(-1)?.sequence ?? this.acknowledged
    this.waiting.push(...commands.filter(({ sequence }) => sequence > last))
    this.skipTo(MAX_WAITING)
  }

  /** Commands to run during this server step, or how many ticks to run with released keys. */
  next(): { commands: Command[]; idleTicks: number } {
    this.credit = Math.min(MAX_CREDIT, this.credit + TICKS_PER_STEP * CLOCK_MARGIN)
    if (this.waiting.length === 0) {
      // Nobody hangs in the air by staying silent.
      const idleTicks = ++this.silentSteps > PATIENCE ? Math.min(TICKS_PER_STEP, Math.floor(this.credit)) : 0
      this.credit -= idleTicks
      return { commands: [], idleTicks }
    }
    this.silentSteps = 0
    const wanted = this.waiting.length > BACKLOG ? TICKS_PER_STEP * 2 : TICKS_PER_STEP
    const commands = this.waiting.splice(0, Math.min(wanted, Math.floor(this.credit)))
    this.credit -= commands.length
    this.acknowledged = commands.at(-1)?.sequence ?? this.acknowledged
    // Without credit left, the backlog would only delay this player for ever.
    if (this.credit < 1) this.skipTo(BACKLOG)
    return { commands, idleTicks: 0 }
  }

  /** Forgets the oldest commands beyond `count`. The client will be corrected. */
  private skipTo(count: number): void {
    const excess = this.waiting.length - count
    if (excess > 0) this.acknowledged = this.waiting.splice(0, excess).at(-1)!.sequence
  }
}
