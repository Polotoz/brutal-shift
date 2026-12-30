export interface MovementConfig {
  /** Meters. */
  height: number
  eyeHeight: number
  radius: number
  stepHeight: number
  /** Meters/second. */
  groundSpeed: number
  stopSpeed: number
  jumpVelocity: number
  /** Seconds after walking off a ledge during which a jump still works. */
  lateJumpSeconds: number
  /** Speed away from the ground plane above which a grounded player takes off (ramps, stair tops). */
  rampLaunchSpeed: number
  /** Unitless coefficients, multiplied by the desired speed. */
  groundAcceleration: number
  airAcceleration: number
  groundFriction: number
  /** Turning strength (m/s²) while airborne with only forward/backward held. 0 disables it. */
  airControl: number
  /** Meters/second². */
  gravity: number
  maxSlopeDegrees: number
  autoBunnyHop: boolean
}

/** Single source of truth for movement tuning. See docs/MOVEMENT.md. */
export const DEFAULT_MOVEMENT: Readonly<MovementConfig> = {
  height: 1.8,
  eyeHeight: 1.62,
  radius: 0.32,
  stepHeight: 0.35,
  groundSpeed: 8.5,
  stopSpeed: 2.5,
  jumpVelocity: 7.5,
  lateJumpSeconds: 0.08,
  rampLaunchSpeed: 5,
  groundAcceleration: 14,
  airAcceleration: 1.5,
  groundFriction: 6,
  airControl: 45,
  gravity: 22,
  maxSlopeDegrees: 46,
  autoBunnyHop: true,
}

/** Values the in-game tuning panel may edit, with [min, max, step]. */
export const MOVEMENT_TUNING_RANGES = {
  groundSpeed: [2, 20, 0.1],
  groundAcceleration: [1, 40, 0.5],
  groundFriction: [0, 20, 0.25],
  stopSpeed: [0, 10, 0.1],
  airAcceleration: [0, 10, 0.1],
  airControl: [0, 200, 1],
  gravity: [2, 60, 0.5],
  jumpVelocity: [1, 20, 0.1],
  lateJumpSeconds: [0, 0.3, 0.01],
  rampLaunchSpeed: [0, 20, 0.25],
  stepHeight: [0, 0.6, 0.01],
  maxSlopeDegrees: [10, 70, 1],
} as const satisfies Partial<Record<keyof MovementConfig, readonly [number, number, number]>>

export type TunableMovementKey = keyof typeof MOVEMENT_TUNING_RANGES
