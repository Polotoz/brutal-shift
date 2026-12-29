import { MUTATORS, pointsOf, TEAMS, type RoomMessages } from '@brutal-shift/shared'
import type { RoomView } from '../networking/roomView.ts'
import { colorOf, TEAM_COLORS } from '../rendering/remotePlayers.ts'
import { element, setText } from './element.ts'
import { clock } from './sessionReport.ts'

const REFRESH_SECONDS = 0.2
const COLUMNS = ['#', 'OPERATOR', 'FRAGS', 'DEATHS', 'ASSISTS', 'FLAGS', 'PING', 'SCORE'] as const
const FLAGS_COLUMN = COLUMNS.indexOf('FLAGS')

/** Results of the match, shown while a key is held and once the match is over. */
export class Scoreboard {
  private readonly root: HTMLElement
  private readonly title: HTMLElement
  private readonly summary: HTMLElement
  private readonly table: HTMLElement
  private readonly rows: HTMLElement[][] = []
  private elapsed = 0

  constructor(root: HTMLElement) {
    this.root = element('report scoreboard', root)
    this.root.hidden = true
    this.title = element('report-title', this.root)
    this.summary = element('report-summary', this.root)
    this.table = element('report-table', this.root)
    this.rows.push(COLUMNS.map((title) => element('report-head', this.table, title)))
  }

  hide(): void {
    this.root.hidden = true
  }

  update(dt: number, visible: boolean, room: RoomView): void {
    this.elapsed += dt
    if (visible === !this.root.hidden && (!visible || this.elapsed < REFRESH_SECONDS)) return
    this.elapsed = 0
    this.root.hidden = !visible
    if (!visible) return

    const { phase, timeLeft } = room.match
    const isOver = phase === 'finished'
    setText(this.title, isOver ? describeWinner(room) : 'SCOREBOARD')
    const line = isOver ? `NEXT MATCH SOON   ${Math.ceil(timeLeft ?? 0)}` : describeRules(room)
    setText(this.summary, room.teamScores ? `${line}\n${describeScore(room)}` : line)
    // Teams one after the other, the best one first. Sorting keeps the order inside each team.
    const [first, second] = room.teamScores ?? [0, 0]
    const best = second > first ? 1 : 0
    const scores = room.scores.sort((a, b) => Number(b.team === best) - Number(a.team === best))
    this.table.classList.toggle('with-flags', room.mode.flags)
    while (this.rows.length < scores.length + 1)
      this.rows.push(COLUMNS.map(() => element('report-cell', this.table)))
    this.rows.forEach((cells, row) => {
      const i = row - 1
      const line = scores[i]
      for (const [column, cell] of cells.entries()) {
        cell.hidden = (row > 0 && !line) || (column === FLAGS_COLUMN && !room.mode.flags)
        cell.classList.toggle('own', line?.isSelf ?? false)
        cell.classList.toggle('away', line?.connected === false)
      }
      if (!line) return
      const { name, team, frags, deaths, assists, captures, isBot } = line
      const ping = isBot ? 'BOT' : line.ping
      const rank = i - scores.findIndex((other) => other.team === team) + 1
      ;[rank, name, frags, deaths, assists, captures, ping, pointsOf(line)].forEach((value, c) =>
        setText(cells[c]!, String(value)),
      )
      cells[1]!.style.color = colorOf(line)
    })
  }
}

const describeRules = ({ mode, level, mutators }: RoomView): string =>
  [
    mode.name,
    level.map.name,
    mode.scoreLimit && `${mode.scoreLimit} ${mode.flags ? 'CAPTURES' : 'FRAGS'}`,
    `${mode.duration / 60} MINUTES`,
    ...mutators.map((id) => MUTATORS[id].name),
  ]
    .filter(Boolean)
    .join('   ')

function describeWinner(room: RoomView): string {
  const { winner } = room.match
  if (!room.teamScores) return room.isSelf(winner) ? 'YOU WIN' : `${room.nameOf(winner)} WINS`
  return `${TEAMS[winner === '1' ? 1 : 0]} WINS`
}

function describeScore({ mode, scores, teamScores, ownTeam }: RoomView): string {
  const limit = mode.scoreLimit === null ? '' : ` / ${mode.scoreLimit}`
  if (teamScores)
    return TEAMS.map(
      (name, team) => `${name}${team === ownTeam ? ' (YOU)' : ''} ${teamScores[team]}${limit}`,
    ).join('   ')
  const rank = scores.findIndex(({ isSelf }) => isSelf)
  const frags = scores[rank]?.frags ?? 0
  const rival = scores.find(({ isSelf }) => !isSelf)
  // Someone who only watches has no score.
  if (rank < 0)
    return scores
      .slice(0, 2)
      .map(({ name, frags: own }) => `${name} ${own}${limit}`)
      .join('   ')
  if (mode.maxPlayers === 2) return rival ? `${frags} : ${rival.frags}   VS ${rival.name}` : `${frags} FRAGS`
  return `${frags}${limit} FRAGS   RANK ${rank + 1} / ${scores.length}`
}

/** One line for each flag, with its color. */
export const describeFlags = (room: RoomView): { text: string; color: string }[] =>
  room.flags.map(({ team, isHome, carrier }) => {
    const place = isHome ? 'HOME' : carrier === null ? 'ON THE FLOOR' : `TAKEN BY ${room.nameOf(carrier)}`
    const isMine = carrier !== null && room.isSelf(carrier)
    return {
      text: `${TEAMS[team]} FLAG   ${isMine ? 'YOURS / BRING IT HOME' : place}`,
      color: TEAM_COLORS[team],
    }
  })

/** What just happened to a flag, from the point of view of whoever looks. */
export function describeFlagEvent({ event, team, by }: RoomMessages['flag'], room: RoomView): string {
  const { ownTeam } = room
  if (event === 'captured') return `${TEAMS[team === 0 ? 1 : 0]} SCORES`
  if (event === 'taken' && by !== null && room.isSelf(by)) return 'YOU HAVE THE FLAG'
  const whose = ownTeam === null ? TEAMS[team] : team === ownTeam ? 'YOUR' : 'THEIR'
  return `${whose} FLAG IS ${{ taken: 'TAKEN', dropped: 'DOWN', returned: 'BACK' }[event]}`
}

/** Both texts at the top of the screen. */
export function describeMatch(room: RoomView): { time: string; score: string } {
  const { phase, timeLeft } = room.match
  // The last second is still shown as one.
  const left = Math.ceil(timeLeft ?? 0)
  const time = {
    waiting: 'WAITING FOR PLAYERS',
    countdown: `STARTS IN ${left}`,
    playing: clock(left),
    overtime: 'OVERTIME',
    finished: 'MATCH OVER',
  }[phase]
  return { time, score: describeScore(room) }
}
