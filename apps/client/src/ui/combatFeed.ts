import { element } from './element.ts'

const LINES = 5
const LINE_SECONDS = 5

interface Line {
  root: HTMLElement
  left: number
}

/** Who destroyed what with which weapon, most recent at the bottom. */
export class CombatFeed {
  private readonly root: HTMLElement
  private lines: Line[] = []

  constructor(root: HTMLElement) {
    this.root = element('combat-feed', root)
  }

  update(dt: number): void {
    for (const line of this.lines) {
      line.left -= dt
      line.root.style.opacity = Math.max(0, Math.min(1, line.left * 2)).toFixed(2)
      if (line.left <= 0) line.root.remove()
    }
    if (this.lines.some((line) => line.left <= 0)) this.lines = this.lines.filter((line) => line.left > 0)
  }

  clear(): void {
    for (const { root } of this.lines) root.remove()
    this.lines = []
  }

  add(from: string, means: string, to: string, isDeath = false): void {
    const root = element(isDeath ? 'feed-line own-death' : 'feed-line', this.root)
    element('feed-name', root, from)
    element('feed-means', root, means)
    element('feed-name', root, to)
    this.lines.push({ root, left: LINE_SECONDS })
    if (this.lines.length > LINES) this.lines.shift()!.root.remove()
  }
}
