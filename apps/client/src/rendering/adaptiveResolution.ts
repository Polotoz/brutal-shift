/** Shares of the chosen resolution. */
const STEPS = [1, 0.9, 0.8, 0.7, 0.6] as const
/** Of a frame at 60 FPS, what the arena may take on the graphics card: the browser needs the rest. Milliseconds. */
const BUDGET = 13.5
/** Some computers already miss frames below that budget. It then goes down, but not further: something else is slow. */
const LEAST_BUDGET = 10.5
/** Milliseconds between two frames when at least one was missed at 60 FPS, and the share of them that shows. */
const LATE = 25
const LATE_SHARE = 0.08
/** A finer picture must fit with some room, or the resolution would keep changing. */
const MARGIN = 0.85
/** Measures behind each decision, about one second. A single slow frame changes nothing. */
const SAMPLES = 20

/** Chooses the resolution that keeps 60 FPS, from the time the graphics card really takes. */
export class AdaptiveResolution {
  private step = 0
  private times: number[] = []
  private budget = BUDGET
  private frames = 0
  private late = 0

  get scale(): number {
    return STEPS[this.step]!
  }

  /** Takes the time since the last frame, in milliseconds. Call it for every frame. */
  follow(interval: number): void {
    this.frames++
    if (interval > LATE) this.late++
  }

  /** Takes one measure, in milliseconds. Returns true when `scale` has changed. */
  add(time: number): boolean {
    this.times.push(time)
    if (this.times.length < SAMPLES) return false
    const middle = this.times.sort((a, b) => a - b)[SAMPLES / 2]!
    const isLate = this.late > this.frames * LATE_SHARE
    this.times = []
    this.frames = this.late = 0
    if (isLate) this.budget = Math.max(LEAST_BUDGET, Math.min(this.budget, middle * 0.95))
    if (middle > this.budget && this.step < STEPS.length - 1) {
      this.step++
      return true
    }
    const finer = STEPS[this.step - 1]
    if (finer === undefined || middle * (finer / this.scale) ** 2 > this.budget * MARGIN) return false
    this.step--
    return true
  }

  reset(): void {
    this.step = 0
    this.times = []
    this.budget = BUDGET
    this.frames = this.late = 0
  }
}

/** In no type of TypeScript. */
interface TimerExtension {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

/** Time taken by the graphics card, known a few frames later. Only Chromium gives it. */
export class GpuTimer {
  private readonly gl: WebGL2RenderingContext
  private readonly extension: TimerExtension
  private readonly query: WebGLQuery
  private state: 'idle' | 'measuring' | 'waiting' = 'idle'

  private constructor(gl: WebGL2RenderingContext, extension: TimerExtension) {
    this.gl = gl
    this.extension = extension
    this.query = gl.createQuery()
  }

  static create(gl: WebGL2RenderingContext): GpuTimer | null {
    const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
    return extension && new GpuTimer(gl, extension)
  }

  begin(): void {
    if (this.state !== 'idle') return
    this.gl.beginQuery(this.extension.TIME_ELAPSED_EXT, this.query)
    this.state = 'measuring'
  }

  end(): void {
    if (this.state !== 'measuring') return
    this.gl.endQuery(this.extension.TIME_ELAPSED_EXT)
    this.state = 'waiting'
  }

  /** Milliseconds, once for each measure. */
  read(): number | null {
    const { gl, query } = this
    if (this.state !== 'waiting' || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return null
    this.state = 'idle'
    // The clock of the card changed meanwhile.
    if (gl.getParameter(this.extension.GPU_DISJOINT_EXT)) return null
    return (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6
  }
}
