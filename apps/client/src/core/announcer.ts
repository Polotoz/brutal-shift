import type { MatchPhase, RoomMessages } from '@brutal-shift/shared'
import type { RoomView } from '../networking/roomView.ts'

export type AnnouncerSound = 'tick' | 'horn' | 'multiple' | 'flagGood' | 'flagBad' | 'victory' | 'defeat'
export interface Announcement {
  sound: AnnouncerSound
  /** Shown in large letters. */
  text?: string
}

/** Longest time between two frags of the same series, seconds. */
const SERIES_SECONDS = 3
const SERIES = ['DOUBLE SHIFT', 'TRIPLE SHIFT', 'OVERDRIVE']
/** Frags in a single life. */
const LIVES: Partial<Record<number, string>> = { 5: 'RED HOT', 10: 'WHITE HOT', 15: 'MELTDOWN' }
const LEAD_CHECK_SECONDS = 0.25
/** Last seconds heard one by one. */
const TICKS: Partial<Record<MatchPhase, number>> = { countdown: 3, playing: 5 }

type Watched = Pick<RoomView, 'match' | 'scores' | 'teamScores' | 'ownTeam' | 'isSelf'> & {
  mode: { flags: boolean }
}

/** Tells whoever plays, or watches, what matters in a match. */
export class Announcer {
  private hasFrag = false
  private series = 0
  private seriesLeft = 0
  private life = 0
  private isLeading = false
  private untilLeadCheck = 0
  private second = Infinity

  /** For another room. */
  reset(): void {
    Object.assign(this, new Announcer())
  }

  kill(
    { killer, victim }: Pick<RoomMessages['kill'], 'killer' | 'victim'>,
    room: Watched,
  ): Announcement | null {
    // Someone may arrive in the middle of a match. The new frag is already counted, or not.
    const frags = room.scores.reduce((sum, line) => sum + Math.max(0, line.frags), 0)
    const isFirst = !this.hasFrag && killer !== victim && frags <= 1
    this.hasFrag ||= killer !== victim
    if (room.isSelf(victim)) this.series = this.life = 0
    if (!room.isSelf(killer) || killer === victim) return null
    this.series = this.seriesLeft > 0 ? this.series + 1 : 1
    this.seriesLeft = SERIES_SECONDS
    this.life++
    const text =
      LIVES[this.life] ??
      SERIES[Math.min(this.series, SERIES.length + 1) - 2] ??
      (isFirst ? 'FIRST SPARK' : undefined)
    return text === undefined ? null : { sound: 'multiple', text }
  }

  phase(phase: MatchPhase, room: Watched): Announcement | null {
    if (phase === 'finished') return this.describeEnd(room)
    if (phase === 'overtime') return { sound: 'horn' }
    if (phase !== 'playing') return null
    this.reset()
    return { sound: 'horn' }
  }

  /** Call it on every frame. */
  update(dt: number, room: Watched): Announcement | null {
    this.seriesLeft -= dt
    this.untilLeadCheck -= dt
    const { phase, timeLeft } = room.match
    const second = timeLeft === null ? Infinity : Math.ceil(timeLeft)
    const hasTurned = second < this.second
    this.second = second
    if (hasTurned && second > 0 && second <= (TICKS[phase] ?? 0)) return { sound: 'tick' }
    if (hasTurned && second === 60 && phase === 'playing') return { sound: 'horn', text: 'ONE MINUTE LEFT' }
    // Captures are already announced one by one.
    if (phase !== 'playing' || room.mode.flags || this.untilLeadCheck > 0) return null
    this.untilLeadCheck = LEAD_CHECK_SECONDS
    return this.describeLead(room)
  }

  private describeLead(room: Watched): Announcement | null {
    const lead = leadOf(room)
    // A tie changes nothing yet.
    if (!lead || lead > 0 === this.isLeading) return null
    this.isLeading = lead > 0
    const who = room.teamScores ? 'YOUR TEAM' : 'YOU'
    return this.isLeading
      ? { sound: 'flagGood', text: `${who} TOOK THE LEAD` }
      : { sound: 'flagBad', text: `${who} LOST THE LEAD` }
  }

  private describeEnd(room: Watched): Announcement {
    const { match, ownTeam, scores } = room
    const isPlaying = scores.some((line) => line.isSelf)
    if (!isPlaying) return { sound: 'horn' }
    const hasWon = ownTeam === null ? room.isSelf(match.winner) : match.winner === String(ownTeam)
    return { sound: hasWon ? 'victory' : 'defeat' }
  }
}

/** Points ahead of the best of the others, null for someone who only watches. */
function leadOf({ teamScores, ownTeam, scores }: Watched): number | null {
  if (teamScores) return ownTeam === null ? null : teamScores[ownTeam] - teamScores[ownTeam === 0 ? 1 : 0]
  const own = scores.find(({ isSelf }) => isSelf)
  const rival = scores.find(({ isSelf }) => !isSelf)
  return own && rival ? own.frags - rival.frags : null
}
