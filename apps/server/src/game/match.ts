import { MATCH, NETWORK, type MatchPhase, type ModeDefinition } from '@brutal-shift/shared'

const steps = (seconds: number): number => seconds * NETWORK.serverRate

/** Decides when a match starts and ends, and who wins. A side is a player, or a team. */
export class Match {
  phase: MatchPhase = 'waiting'
  /** Step at which the phase ends, 0 when it depends on something else. */
  endsAt = 0
  /** Side that won the last match, or an empty text. */
  winner = ''
  private readonly mode: ModeDefinition

  constructor(mode: ModeDefinition) {
    this.mode = mode
  }

  /** Frags only count then. */
  get isLive(): boolean {
    return this.phase === 'playing' || this.phase === 'overtime'
  }

  /**
   * Call it on every server step, with the frags of every side: at least two of them when `canPlay`.
   * Returns true when a new match starts: everything must be reset.
   */
  advance(step: number, frags: ReadonlyMap<string, number>, canPlay: boolean): boolean {
    const isOver = this.endsAt > 0 && step >= this.endsAt
    if (this.phase === 'finished') {
      if (isOver) this.enter('waiting', 0)
      return false
    }
    if (!canPlay) {
      if (this.phase !== 'waiting') this.enter('waiting', 0)
      return false
    }
    if (this.phase === 'waiting') this.enter('countdown', step + steps(MATCH.countdown))
    else if (this.phase === 'countdown') {
      if (!isOver) return false
      this.winner = ''
      this.enter('playing', step + steps(this.mode.duration))
      return true
    } else this.judge(step, isOver, frags)
    return false
  }

  private judge(step: number, isOver: boolean, frags: ReadonlyMap<string, number>): void {
    const [first, second] = [...frags].sort(([, a], [, b]) => b - a)
    const [side, best] = first!
    const isTied = second![1] === best
    const isDecided = this.phase === 'overtime' || isOver || best >= (this.mode.scoreLimit ?? Infinity)
    if (isDecided && !isTied) {
      this.winner = side
      this.enter('finished', step + steps(MATCH.results))
    } else if (isOver) this.enter('overtime', 0)
  }

  private enter(phase: MatchPhase, endsAt: number): void {
    this.phase = phase
    this.endsAt = endsAt
  }
}
