import { NETWORK, type Level, type PlayerCommand, type RoomSnapshot } from '@brutal-shift/shared'
import type { RoomEvent, RoomSource, ViewListener } from '../networking/roomView.ts'
import { SpectatorSession } from '../networking/spectatorSession.ts'
import { snapshotOf, type Replay } from './format.ts'

const PACES = [0.25, 0.5, 1, 2, 4] as const
/** What is read again before the moment asked for, so that everyone is already moving. Seconds. */
const RUN_UP = 0.3

export interface ReplayListener extends ViewListener {
  /** What was on the screen no longer happens. */
  onSeek(): void
}

/** Plays a recording as if it came from the server. */
export class ReplaySession extends SpectatorSession {
  private readonly replay: Replay
  private readonly source: { state: RoomSnapshot }
  private readonly onSeek: () => void
  private index = 0
  /** Server time being shown, seconds. */
  private time: number
  private isSeeking = false

  constructor(replay: Replay, level: Level, listener: ReplayListener) {
    const source: RoomSource = {
      roomId: 'REPLAY',
      sessionId: '',
      state: snapshotOf(replay.header, replay.frames[0]!),
    }
    super(source, level, listener)
    this.replay = replay
    this.source = source as { state: RoomSnapshot }
    this.onSeek = () => listener.onSeek()
    this.time = this.start
    this.receive()
    this.begin()
  }

  override leave(): void {
    // Nobody to tell.
  }

  /** Seconds since the start of the recording, and how long it is. */
  get progress(): { at: number; length: number; pace: number } {
    return { at: this.time - this.start, length: this.end - this.start, pace: this.pace }
  }

  changePace(step: 1 | -1): void {
    this.pace = PACES[PACES.indexOf(this.pace as (typeof PACES)[number]) + step] ?? this.pace
  }

  /** Forward, or backward with a negative number. */
  skip(seconds: number): void {
    this.time = Math.max(this.start, Math.min(this.end, this.time + seconds))
    this.histories.clear()
    this.removeProjectiles()
    const next = this.replay.frames.findIndex(({ step }) => timeOf(step) > this.time - RUN_UP)
    this.index = Math.max(0, next < 0 ? this.replay.frames.length - 1 : next - 1)
    this.isSeeking = true
    this.show()
    this.read()
    this.isSeeking = false
    this.onSeek()
  }

  override advance(frameSeconds: number, input: PlayerCommand): number {
    this.time = Math.min(this.end, this.time + frameSeconds * this.pace)
    this.read()
    return super.advance(frameSeconds, input)
  }

  protected override timeAt(): number {
    return this.time
  }

  protected override emit(events: readonly RoomEvent[]): void {
    if (!this.isSeeking) super.emit(events)
  }

  private get start(): number {
    return timeOf(this.replay.frames[0]!.step)
  }

  private get end(): number {
    return timeOf(this.replay.frames.at(-1)!.step)
  }

  private read(): void {
    const { frames } = this.replay
    while (this.index + 1 < frames.length && timeOf(frames[this.index + 1]!.step) <= this.time) {
      this.index++
      this.show()
    }
  }

  private show(): void {
    const frame = this.replay.frames[this.index]!
    this.source.state = snapshotOf(this.replay.header, frame)
    this.receive()
    for (const event of frame.events) {
      if ('kill' in event) this.emit([{ type: 'kill', ...event.kill }])
      else if ('flag' in event) this.emit([{ type: 'flag', ...event.flag }])
      else this.emit(event.effects.flatMap((effect) => this.interpret(effect)))
    }
  }
}

const timeOf = (step: number): number => step / NETWORK.serverRate
