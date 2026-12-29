export const SIMULATION = {
  tickRate: 120,
  /** Upper bound of ticks run per rendered frame; extra time is dropped to avoid a spiral of death. */
  maxCatchUpSteps: 12,
} as const

export const TICK_SECONDS = 1 / SIMULATION.tickRate
