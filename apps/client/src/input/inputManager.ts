import { WEAPON_IDS, type PlayerCommand, type WeaponId } from '@brutal-shift/shared'
import type { Action } from '../settings/settings.ts'

/** Radians per mouse count at sensitivity 1. */
const RADIANS_PER_COUNT = (0.022 * Math.PI) / 180
/** Wheel travel that changes weapon, in pixels: less than one notch of a mouse wheel. */
const WHEEL_STEP = 50
const WHEEL_LINE = 33
/** A jump asked for slightly before landing still counts, milliseconds. */
const JUMP_MEMORY = 120
export const SKIP_SECONDS = 10
const MAX_PITCH = (89 * Math.PI) / 180

/** Keyboard, mouse and pointer lock. Physical key codes make ZQSD and WASD the same bindings. */
export class InputManager {
  yaw = 0
  pitch = 0
  sensitivity = 1
  invertY = false
  bindings: Record<Action, string>
  onPointerLockChange: (locked: boolean) => void = () => {}
  onRespawn: () => void = () => {}
  /** 1 for the next weapon, -1 for the previous one. */
  onCycleWeapon: (step: 1 | -1) => void = () => {}
  /** Forward or backward in a replay, seconds. */
  onSkip: (seconds: number) => void = () => {}
  /** Weapon asked for since the last simulated tick. */
  weaponRequest: WeaponId | null = null
  private readonly held = new Set<string>()
  /** Pressed since the last simulated tick, so that a click shorter than a frame still counts. */
  private readonly tapped = new Set<string>()
  private jumpAskedAt = -Infinity
  private wheel = 0
  private readonly canvas: HTMLCanvasElement
  private enabled = false

  constructor(canvas: HTMLCanvasElement, bindings: Record<Action, string>) {
    this.canvas = canvas
    this.bindings = bindings
    document.addEventListener('pointerlockchange', () => this.onPointerLockChange(this.locked))
    document.addEventListener('mousemove', (event) => {
      if (this.locked) this.look(event.movementX, event.movementY)
    })
    window.addEventListener('keydown', (event) => {
      if (!this.enabled || isTyping(event)) return
      if (Object.values(this.bindings).includes(event.code)) event.preventDefault()
      if (!event.repeat) this.press(event.code)
    })
    window.addEventListener('keyup', (event) => this.held.delete(event.code))
    window.addEventListener('mousedown', (event) => {
      if (this.locked && this.enabled) this.press(`Mouse${event.button}`)
    })
    window.addEventListener('mouseup', (event) => this.held.delete(`Mouse${event.button}`))
    window.addEventListener(
      'wheel',
      (event) => {
        if (this.locked && this.enabled)
          this.roll(event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : WHEEL_LINE))
      },
      { passive: true },
    )
    window.addEventListener('blur', () => this.held.clear())
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas
  }

  /** Must be called from a user gesture. Resolves to false if the browser refuses, e.g. right after Escape. */
  async lock(): Promise<boolean> {
    try {
      // Raw input: no operating system acceleration.
      try {
        await this.canvas.requestPointerLock({ unadjustedMovement: true })
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'NotSupportedError')) throw error
        await this.canvas.requestPointerLock()
      }
      return true
    } catch (error) {
      console.warn('Mouse capture refused.', error)
      return false
    }
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock()
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (enabled) return
    this.held.clear()
    this.jumped()
    this.consume()
  }

  /** Must be called once the sampled command has been simulated. */
  consume(): void {
    this.tapped.clear()
    this.weaponRequest = null
  }

  /** Must be called when the player has jumped: one press makes one jump. */
  jumped(): void {
    this.jumpAskedAt = -Infinity
  }

  sample(): PlayerCommand {
    const axis = (positive: Action, negative: Action) =>
      Number(this.isHeld(positive)) - Number(this.isHeld(negative))
    return {
      forward: axis('forward', 'backward'),
      right: axis('right', 'left'),
      jump: this.isHeld('jump') || performance.now() - this.jumpAskedAt < JUMP_MEMORY,
      yaw: this.yaw,
      pitch: this.pitch,
      fire: this.isHeld('fire'),
      weapon: this.weaponRequest,
    }
  }

  isHeld(action: Action): boolean {
    const code = this.bindings[action]
    return this.held.has(code) || this.tapped.has(code)
  }

  private press(code: string): void {
    this.held.add(code)
    this.tapped.add(code)
    if (code === this.bindings.jump) this.jumpAskedAt = performance.now()
    if (code === this.bindings.respawn) this.onRespawn()
    // shortcut: fixed keys, make them bindings if someone moves with the arrows and watches replays.
    if (code === 'ArrowLeft' || code === 'ArrowRight')
      this.onSkip(code === 'ArrowLeft' ? -SKIP_SECONDS : SKIP_SECONDS)
    this.weaponRequest = WEAPON_IDS.find((id) => this.bindings[id] === code) ?? this.weaponRequest
  }

  private roll(delta: number): void {
    if (Math.sign(delta) !== Math.sign(this.wheel)) this.wheel = 0
    this.wheel += delta
    if (Math.abs(this.wheel) < WHEEL_STEP) return
    this.onCycleWeapon(this.wheel > 0 ? 1 : -1)
    this.wheel = 0
  }

  private look(dx: number, dy: number): void {
    const scale = this.sensitivity * RADIANS_PER_COUNT
    this.yaw = (this.yaw - dx * scale) % (Math.PI * 2)
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch - dy * scale * (this.invertY ? -1 : 1)))
  }
}

const isTyping = ({ target }: KeyboardEvent): boolean =>
  target instanceof HTMLInputElement && ['text', 'number'].includes(target.type)
