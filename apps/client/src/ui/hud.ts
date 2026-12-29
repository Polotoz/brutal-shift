import {
  horizontalLength,
  wishDirection,
  type MovementStatistics,
  type PlayerInput,
  type PlayerState,
} from '@brutal-shift/shared'
import type { Settings } from '../settings/settings.ts'
import { element, setText } from './element.ts'

const REFRESH_SECONDS = 1 / 30
const NOTICE_SECONDS = 1.6
/** Speed at which the gauge is full. */
const GAUGE_SPEED = 25

/** In-game overlay. Plain DOM, refreshed at 30 Hz at most. */
export class Hud {
  private readonly root: HTMLElement
  private readonly crosshair: HTMLElement
  private readonly speedometer: HTMLElement
  private readonly speed: HTMLElement
  private readonly gauge: HTMLElement
  private readonly peak: HTMLElement
  private readonly area: HTMLElement
  private readonly notice: HTMLElement
  private readonly fps: HTMLElement
  private readonly room: HTMLElement
  private readonly flags: readonly HTMLElement[]
  private readonly signal: HTMLElement
  private readonly watch: HTMLElement
  private readonly training: HTMLElement
  private readonly rows = new Map<string, HTMLElement>()
  private readonly velocityNeedle: HTMLElement
  private readonly inputNeedle: HTMLElement
  private elapsed = 0
  private noticeLeft = 0
  private frames = 0
  private fpsElapsed = 0

  constructor(root: HTMLElement) {
    this.root = root
    this.crosshair = element('crosshair', root)
    for (const arm of ['top', 'bottom', 'left', 'right', 'dot']) element(`crosshair-${arm}`, this.crosshair)

    this.area = element('hud-area', root)
    this.fps = element('hud-fps', root)
    this.room = element('hud-room', root)
    const flags = element('hud-flags', root)
    this.flags = [element('hud-flag', flags), element('hud-flag', flags)]
    this.signal = element('hud-signal', root, 'SIGNAL LOST / RECONNECTING')
    this.signal.setAttribute('role', 'status')
    this.signal.hidden = true
    this.watch = element('hud-watch', root)
    this.notice = element('hud-notice', root)
    this.notice.setAttribute('role', 'status')

    this.speedometer = element('speedometer', root)
    this.speed = element('speed-value', this.speedometer, '0.0')
    element('speed-unit', this.speedometer, 'M/S')
    const track = element('speed-track', this.speedometer)
    this.gauge = element('speed-gauge', track)
    this.peak = element('speed-peak', track)

    this.training = element('training', root)
    element('panel-title', this.training, 'MOVEMENT TRAINING / F4')
    for (const label of ['HORIZONTAL', 'VERTICAL', 'TOTAL', 'MAXIMUM', 'GROUNDED', 'JUMPS', 'LAST JUMP']) {
      const row = element('panel-row', this.training)
      element('panel-label', row, label)
      this.rows.set(label, element('panel-value', row))
    }
    const compass = element('compass', this.training)
    this.velocityNeedle = element('needle needle-velocity', compass)
    this.inputNeedle = element('needle needle-input', compass)
    const legend = element('compass-legend', this.training)
    element('legend-velocity', legend, 'VELOCITY')
    element('legend-input', legend, 'INPUT')
  }

  set visible(visible: boolean) {
    this.root.hidden = !visible
  }

  toggleTraining(): void {
    this.training.hidden = !this.training.hidden
  }

  configure(settings: Settings): void {
    this.speedometer.hidden = !settings.showSpeedometer
    this.fps.hidden = !settings.showFps
    const { style } = this.crosshair
    style.setProperty('--color', settings.crosshairColor)
    style.setProperty('--size', `${settings.crosshairSize}px`)
    style.setProperty('--gap', `${settings.crosshairGap}px`)
    style.setProperty('--thickness', `${settings.crosshairThickness}px`)
    style.opacity = String(settings.crosshairOpacity)
    this.crosshair.classList.toggle('with-dot', settings.crosshairDot)
  }

  /** An empty text outside of rooms. */
  showRoom(text: string): void {
    setText(this.room, text)
  }

  /** Nothing in modes without flags. */
  showFlags(lines: readonly { text: string; color: string }[]): void {
    this.flags.forEach((node, i) => {
      setText(node, lines[i]?.text ?? '')
      node.style.color = lines[i]?.color ?? ''
    })
  }

  /** What a spectator is looking at and which keys to use, null for a player. */
  showWatching(text: string | null): void {
    this.root.classList.toggle('watching', text !== null)
    setText(this.watch, text ?? '')
  }

  set signalLost(lost: boolean) {
    this.signal.hidden = !lost
  }

  notify(text: string): void {
    setText(this.notice, text)
    this.notice.classList.add('active')
    this.noticeLeft = NOTICE_SECONDS
  }

  update(
    dt: number,
    state: PlayerState,
    input: PlayerInput,
    statistics: MovementStatistics,
    area: string,
  ): void {
    this.frames++
    this.fpsElapsed += dt
    if (this.noticeLeft > 0) {
      this.noticeLeft -= dt
      if (this.noticeLeft <= 0) this.notice.classList.remove('active')
    }
    this.elapsed += dt
    if (this.elapsed < REFRESH_SECONDS) return
    this.elapsed %= REFRESH_SECONDS

    if (this.fpsElapsed >= 0.5) {
      setText(this.fps, `${Math.round(this.frames / this.fpsElapsed)} FPS`)
      this.frames = 0
      this.fpsElapsed = 0
    }
    const { velocity, grounded } = state
    const speed = horizontalLength(velocity)
    setText(this.speed, speed.toFixed(1))
    setText(this.area, area)
    this.gauge.style.clipPath = `inset(0 ${(100 - Math.min(100, (speed / GAUGE_SPEED) * 100)).toFixed(1)}% 0 0)`
    this.peak.style.left = `${Math.min(100, (statistics.maxSpeed / GAUGE_SPEED) * 100)}%`
    if (this.training.hidden) return

    const row = (label: string, text: string) => setText(this.rows.get(label)!, text)
    row('HORIZONTAL', `${speed.toFixed(2)} m/s`)
    row('VERTICAL', `${velocity.y.toFixed(2)} m/s`)
    row('TOTAL', `${Math.hypot(speed, velocity.y).toFixed(2)} m/s`)
    row('MAXIMUM', `${statistics.maxSpeed.toFixed(2)} m/s`)
    row('GROUNDED', grounded ? 'YES' : 'NO')
    row('JUMPS', String(statistics.jumpCount))
    row('LAST JUMP', `${statistics.lastJumpDistance.toFixed(2)} m`)
    // Both needles are relative to the view: up means straight ahead.
    aim(this.velocityNeedle, velocity.x, velocity.z, input.yaw, Math.min(1, speed / 12))
    const wish = wishDirection(input)
    aim(this.inputNeedle, wish.x, wish.z, input.yaw, Math.hypot(wish.x, wish.z))
  }
}

function aim(needle: HTMLElement, x: number, z: number, yaw: number, size: number): void {
  const ahead = -Math.sin(yaw) * x - Math.cos(yaw) * z
  const side = Math.cos(yaw) * x - Math.sin(yaw) * z
  needle.style.transform = `rotate(${Math.atan2(side, ahead)}rad) scaleY(${size.toFixed(3)})`
}
