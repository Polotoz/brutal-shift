import type { PlayerState } from '@brutal-shift/shared'
import type { RoomSession } from '../networking/roomSession.ts'
import type { Renderer } from '../rendering/renderer.ts'
import { element, setText } from '../ui/element.ts'

const REFRESH_SECONDS = 0.25

export interface FrameTimings {
  /** Milliseconds spent this frame in each part of the main thread. */
  simulation: number
  render: number
}

/** F3 overlay: rolling averages over the refresh period, plus the worst frame. */
export class DebugOverlay {
  private readonly panel: HTMLElement
  private readonly body: HTMLElement
  private elapsed = 0
  private frames = 0
  private worst = 0
  private simulation = 0
  private render = 0
  private traffic = { snapshots: 0, sent: 0, received: 0 }

  constructor(root: HTMLElement) {
    this.panel = element('debug', root)
    this.panel.hidden = true
    element('panel-title', this.panel, 'DIAGNOSTICS / F3')
    this.body = element('debug-body', this.panel)
  }

  /** Returns true when the panel is now visible. */
  toggle(): boolean {
    this.panel.hidden = !this.panel.hidden
    return !this.panel.hidden
  }

  update(
    dt: number,
    timings: FrameTimings,
    renderer: Renderer,
    state: PlayerState | null,
    colliders: number,
    room: RoomSession | undefined,
  ): void {
    this.elapsed += dt
    this.frames++
    this.worst = Math.max(this.worst, dt)
    this.simulation += timings.simulation
    this.render += timings.render
    if (this.elapsed < REFRESH_SECONDS) return
    if (!this.panel.hidden) {
      const { drawCalls, triangles, geometries, textures, textureMegabytes, resolution, arenaScale } =
        renderer.statistics
      const average = (total: number) => (total / this.frames).toFixed(2)
      const lines = [
        `FPS         ${Math.round(this.frames / this.elapsed)}`,
        `FRAME       ${((this.elapsed / this.frames) * 1000).toFixed(2)} ms  (max ${(this.worst * 1000).toFixed(1)})`,
        `SIMULATION  ${average(this.simulation)} ms  (collision included)`,
        `RENDER CPU  ${average(this.render)} ms`,
        `RESOLUTION  ${resolution}  ARENA ×${arenaScale}`,
        `DRAW CALLS  ${drawCalls}`,
        `TRIANGLES   ${triangles}`,
        `GEOMETRIES  ${geometries}`,
        `TEXTURES    ${textures}  (about ${textureMegabytes.toFixed(0)} MB)`,
        `DOWNLOADED  ${(downloadedBytes() / 2 ** 20).toFixed(1)} MB of assets`,
        `COLLIDERS   ${colliders}`,
      ]
      if (state) {
        const { position: p, velocity: v, grounded } = state
        lines.push(
          `POSITION    ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)}`,
          `VELOCITY    ${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.z.toFixed(2)}`,
          `GROUNDED    ${grounded ? 'YES' : 'NO'}`,
        )
      }
      if (room) {
        const perSecond = (key: 'snapshots' | 'sent') =>
          Math.max(0, room.traffic[key] - this.traffic[key]) / this.elapsed
        lines.push(
          `PING        ${Math.round(room.ping)} ms`,
          `SNAPSHOTS   ${Math.round(perSecond('snapshots'))} /s`,
          `COMMANDS    ${(perSecond('sent') / 1024).toFixed(1)} KB/s  (${room.pending} waiting)`,
          `CORRECTIONS ${room.corrections}`,
        )
      }
      setText(this.body, lines.join('\n'))
    }
    if (room) this.traffic = { ...room.traffic }
    this.elapsed = 0
    this.frames = 0
    this.worst = 0
    this.simulation = 0
    this.render = 0
  }
}

/** Compressed size of every model, texture and lightmap loaded so far, also when they came from the cache. */
const downloadedBytes = (): number =>
  performance
    .getEntriesByType('resource')
    .filter(({ name }) => name.includes('/assets/'))
    .reduce((sum, entry) => sum + (entry as PerformanceResourceTiming).encodedBodySize, 0)
