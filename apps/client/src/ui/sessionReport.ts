import { WEAPON_IDS, WEAPONS, type CombatStatistics, type MovementStatistics } from '@brutal-shift/shared'
import { element, setText } from './element.ts'

const REFRESH_SECONDS = 0.2
const COLUMNS = ['FIRED', 'HITS', 'ACCURACY', 'DAMAGE', 'DESTROYED'] as const

/** Table shown while its key is held: results of the current training session, weapon by weapon. */
export class SessionReport {
  private readonly root: HTMLElement
  private readonly summary: HTMLElement
  private readonly cells: HTMLElement[][]
  private elapsed = 0

  constructor(root: HTMLElement) {
    this.root = element('report', root)
    this.root.hidden = true
    element('report-title', this.root, 'SESSION REPORT')
    this.summary = element('report-summary', this.root)
    const table = element('report-table', this.root)
    for (const title of ['WEAPON', ...COLUMNS]) element('report-head', table, title)
    this.cells = WEAPON_IDS.map((id) => {
      element('report-weapon', table, WEAPONS[id].name)
      return COLUMNS.map(() => element('report-cell', table))
    })
  }

  hide(): void {
    this.root.hidden = true
  }

  update(dt: number, visible: boolean, combat: CombatStatistics, movement: MovementStatistics): void {
    this.elapsed += dt
    if (visible === !this.root.hidden && (!visible || this.elapsed < REFRESH_SECONDS)) return
    this.elapsed = 0
    this.root.hidden = !visible
    if (!visible) return
    setText(
      this.summary,
      [
        `TIME ${clock(combat.time)}`,
        `TARGETS ${combat.destroyed}`,
        `DEATHS ${combat.deaths}`,
        `TOP SPEED ${movement.maxSpeed.toFixed(1)} M/S`,
      ].join('   '),
    )
    WEAPON_IDS.forEach((id, i) => {
      const { fired, hits, damage, destroyed } = combat.weapons[id]
      const accuracy = fired ? `${Math.round((hits / fired) * 100)}%` : '-'
      ;[fired, hits, accuracy, damage, destroyed].forEach((value, c) =>
        setText(this.cells[i]![c]!, String(value)),
      )
    })
  }
}

/** Minutes and seconds. */
export const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
