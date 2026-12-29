/** Paints, lights and directions shared by every map. */
export const PAINT_WHITE = '#d1cdc0'
export const PAINT_RED = '#e33524'
export const PAINT_ORANGE = '#ff6a16'
export const PAINT_YELLOW = '#e7b52a'
export const PAINT_COLD = '#8cbccb'
export const LIGHT_COLD = '#a9d2e4'
export const LIGHT_NEUTRAL = '#efe6cf'
export const LIGHT_RED = '#ff3a24'
export const LIGHT_ORANGE = '#ff7a26'
export const NORTH = [0, 0, -1] as const
export const SOUTH = [0, 0, 1] as const
export const EAST = [1, 0, 0] as const
export const WEST = [-1, 0, 0] as const
export const SKY = [0, 1, 0] as const
export const range = (a: number, c: number) => [Math.min(a, c), Math.max(a, c)] as const

/** Maps with two equal sides describe one of them: `side` 1 leaves it as is, -1 turns it around the origin. */
export type Side = 1 | -1
const OPPOSITE = { '+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z' } as const
export const facing = (side: Side, up: keyof typeof OPPOSITE) => (side === 1 ? up : OPPOSITE[up])
export const turned = (side: Side, [x, y, z]: readonly [number, number, number]) =>
  // Never minus zero.
  [x * side + 0, y, z * side + 0] as const
/** Degrees, for something turned with its side. */
export const turnedYaw = (side: Side, yaw: number): number =>
  side === 1 ? yaw : yaw > 0 ? yaw - 180 : yaw + 180
export const SIDES = [1, -1] as const
/** The same list for both sides. */
export const everywhere = <T>(describe: (side: Side) => T[]): T[] => SIDES.flatMap(describe)
