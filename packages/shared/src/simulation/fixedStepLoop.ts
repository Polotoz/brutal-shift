/** Converts variable frame time into a whole number of fixed simulation ticks. */
export class FixedStepLoop {
  /** Fraction of a tick accumulated but not simulated yet, for render interpolation. */
  alpha = 0
  private accumulator = 0
  private readonly stepSeconds: number
  private readonly maxSteps: number
  private readonly tick: () => void

  constructor(stepSeconds: number, maxSteps: number, tick: () => void) {
    this.stepSeconds = stepSeconds
    this.maxSteps = maxSteps
    this.tick = tick
  }

  /** Returns the number of ticks that ran. */
  advance(frameSeconds: number): number {
    this.accumulator += Math.max(0, frameSeconds)
    // The epsilon keeps 1/60 s worth exactly two 1/120 s ticks despite rounding.
    let steps = Math.floor(this.accumulator / this.stepSeconds + 1e-9)
    if (steps > this.maxSteps) {
      steps = this.maxSteps
      this.accumulator = steps * this.stepSeconds
    }
    this.accumulator = Math.max(0, this.accumulator - steps * this.stepSeconds)
    for (let i = 0; i < steps; i++) this.tick()
    this.alpha = Math.min(1, this.accumulator / this.stepSeconds)
    return steps
  }

  reset(): void {
    this.accumulator = 0
    this.alpha = 0
  }
}
