import { MapBuilder, quantize } from './builder.ts'
import {
  PAINT_WHITE,
  PAINT_RED,
  PAINT_ORANGE,
  PAINT_YELLOW,
  PAINT_COLD,
  LIGHT_COLD,
  LIGHT_NEUTRAL,
  LIGHT_RED,
  LIGHT_ORANGE,
  NORTH,
  SOUTH,
  EAST,
  WEST,
  SKY,
  range,
} from './palette.ts'
import type { MapDefinition } from './types.ts'

/*
 * SECTOR 09 — abandoned reactor complex. Layout and intentions: docs/MAP_DESIGN.md.
 *
 * -Z is north. Floors: MAINTENANCE y=-5, main y=0, upper y=6. The lightmap is baked from this file:
 * run `pnpm bake` after any change.
 */

const b = new MapBuilder()

shell()
underground()
reactorChamber()
reactorCore()
foundry()
cooling()
transfer()
upperDeck()
machinery()
typography()

export const SECTOR_09: MapDefinition = {
  id: 'sector-09',
  name: 'SECTOR 09',
  bounds: { min: [-30, -18, -37.5], max: [30, 18, 37.5] },
  brushes: quantize(b.brushes),
  decals: b.decals,
  bakedLights: quantize(b.lights),
  dynamicLights: [
    { position: [0, 2.8, 5], color: LIGHT_ORANGE, intensity: 26, range: 16, animation: 'pulse' },
    { position: [0, 2.8, -5], color: LIGHT_ORANGE, intensity: 26, range: 16, animation: 'pulse' },
    { position: [-8, -1.6, 10.5], color: LIGHT_COLD, intensity: 14, range: 11, animation: 'flicker' },
    { position: [8, 4.6, 31], color: LIGHT_RED, intensity: 16, range: 12, animation: 'flicker' },
  ],
  effects: [
    { type: 'core', position: [0, 0.8, 0], radius: 2.1, height: 4 },
    { type: 'core', position: [0, 11.6, 0], radius: 1.8, height: 2.4 },
    { type: 'fan', position: [-24, 8.7, -17.75], axis: 'z', radius: 1.6, speed: 2.4 },
    { type: 'fan', position: [29.75, 8.5, -28], axis: 'x', radius: 1.8, speed: -1.5 },
    { type: 'steam', position: [-6.5, -5, 6.5], height: 5, radius: 1.2 },
    { type: 'steam', position: [-20.3, 5, -4.3], height: 4, radius: 0.8 },
    { type: 'steam', position: [19.2, 4.6, 5], height: 5, radius: 0.9 },
    { type: 'steam', position: [5.5, -14, -3], height: 9, radius: 1.8 },
    { type: 'shaft', from: [-24, 8.7, -17.4], to: [-23, 0.4, -6], radius: [1.5, 3.4], color: LIGHT_COLD },
    { type: 'shaft', from: [29.4, 8.5, -28], to: [18, 0.4, -29.5], radius: [1.7, 3.6], color: LIGHT_NEUTRAL },
    { type: 'shaft', from: [-7.2, 17.2, 9], to: [-9.6, 0.2, 11], radius: [0.9, 3], color: LIGHT_COLD },
    { type: 'shaft', from: [7.2, 17.2, -9], to: [9.6, 0.2, -11], radius: [0.9, 3], color: LIGHT_COLD },
    { type: 'beacon', position: [29.6, 5.95, 25] },
    { type: 'beacon', position: [29.6, 5.95, 32] },
    { type: 'beacon', position: [-29.6, 5.95, 24.5] },
    { type: 'beacon', position: [-29.6, 5.95, 31.5] },
    { type: 'beacon', position: [14.6, 6.9, -33] },
    { type: 'screen', position: [5.4, 7.9, 17.92], yaw: 0, width: 1.5, height: 1 },
    { type: 'screen', position: [7.3, 7.9, 17.92], yaw: 0, width: 1.5, height: 1 },
    { type: 'screen', position: [-5.4, 7.9, -17.92], yaw: 180, width: 1.5, height: 1 },
    { type: 'screen', position: [-7.3, 7.9, -17.92], yaw: 180, width: 1.5, height: 1 },
    { type: 'screen', position: [-13.93, -2.9, 7.6], yaw: -90, width: 1.4, height: 0.9 },
  ],
  ambience: [
    { sound: 'core', position: [0, 3, 0], volume: 1 },
    { sound: 'core', position: [0, 12.8, 0], volume: 0.6 },
    { sound: 'fan', position: [-24, 8.7, -17.75], volume: 0.7 },
    { sound: 'fan', position: [29.75, 8.5, -28], volume: 0.7 },
    { sound: 'furnace', position: [21, 1.6, 1], volume: 1 },
    { sound: 'steam', position: [-6.5, -4, 6.5], volume: 0.5 },
    { sound: 'steam', position: [-20.3, 6, -4.3], volume: 0.5 },
    { sound: 'steam', position: [19.2, 6, 5], volume: 0.4 },
    { sound: 'buzz', position: [-8, -1.4, 10.5], volume: 0.5 },
    { sound: 'buzz', position: [8, 4.6, 31], volume: 0.5 },
    { sound: 'portal', position: [-25, 1.8, -34.2], volume: 0.8 },
    { sound: 'pump', position: [12, -3.4, 3], volume: 0.8 },
    { sound: 'pump', position: [-20.3, 2, -2], volume: 0.6 },
  ],
  spawns: [
    { position: [0, 6.02, 30], yaw: 0 },
    { position: [13.6, 0.02, 3], yaw: 90 },
    { position: [-13.6, 0.02, -3], yaw: -90 },
    { position: [-8, 0.02, -31.5], yaw: 180 },
    { position: [21, 0.02, -31], yaw: 90 },
    { position: [-22, 0.02, 27], yaw: -90 },
    { position: [27, 0.02, 30], yaw: 90 },
    { position: [28, 0.02, -15], yaw: 180 },
    { position: [-22, 0.02, -15.5], yaw: 180 },
    { position: [-12.4, -4.98, -6], yaw: 180 },
    { position: [7, -4.98, 12.2], yaw: 90 },
  ],
  jumpPads: [
    { id: 'foundry-lift', position: [23, -5, -7], radius: 1.1, target: [23, 0, -11], apex: 1.8 },
    { id: 'transfer-shaft', position: [0, -5, -25], radius: 1.1, target: [0, 6, -35], apex: 2.5 },
    { id: 'reactor-collar', position: [0, 0, 13], radius: 1.1, target: [0, 6, 4.8], apex: 2.2 },
  ],
  teleporters: [
    {
      id: 'transfer-gate',
      trigger: { min: [-26.6, 0, -34.4], max: [-23.4, 3.6, -34] },
      destination: { position: [0, 6.02, 34.5], yaw: 0 },
    },
  ],
  killVolumes: [{ min: [-9, -20, -9], max: [9, -10, 9] }],
  items: [
    // One weapon per hall, plus a second launcher underground.
    { item: 'demolisher', position: [0, 6, 24.6] },
    { item: 'demolisher', position: [-19, -5, 0] },
    { item: 'lancer', position: [7, 6, -35.3] },
    { item: 'breacher', position: [-23, 0, 1.4] },
    { item: 'arc9', position: [0, 0, -11.4] },
    { item: 'foundry', position: [28, 6, 1] },
    // The strongest items are the most exposed or the deepest.
    { item: 'overcharge', position: [0, 6, -4.8] },
    { item: 'armorHeavy', position: [11.6, -5, -11.6] },
    { item: 'armorLight', position: [-23, 0, -8] },
    { item: 'armorLight', position: [0, 0, 31] },
    { item: 'healthLarge', position: [23.2, 0, -13] },
    { item: 'healthLarge', position: [-28, 6, 14] },
    { item: 'healthMedium', position: [-12.5, 0, 0] },
    { item: 'healthMedium', position: [12.5, 0, -3] },
    { item: 'healthMedium', position: [0, 0, -30] },
    { item: 'healthMedium', position: [0, -5, 9] },
    // Lines of small items mark the bridges and the galleries.
    { item: 'armorShard', position: [-11.5, 6, 0] },
    { item: 'armorShard', position: [-9.5, 6, 0] },
    { item: 'armorShard', position: [-7.5, 6, 0] },
    { item: 'healthSmall', position: [11.5, 6, 0] },
    { item: 'healthSmall', position: [9.5, 6, 0] },
    { item: 'healthSmall', position: [7.5, 6, 0] },
    { item: 'healthSmall', position: [28, 6, -12] },
    { item: 'healthSmall', position: [28, 6, -9] },
    { item: 'healthSmall', position: [28, 6, -6] },
    { item: 'riveterAmmo', position: [14.5, 6, 9] },
    { item: 'riveterAmmo', position: [-22, 0, 30] },
    { item: 'demolisherAmmo', position: [23, 0, 15.5] },
    { item: 'demolisherAmmo', position: [-14.5, 6, -9] },
    { item: 'lancerAmmo', position: [-28, 6, 5] },
    { item: 'lancerAmmo', position: [28, 6, 21.6] },
    { item: 'breacherAmmo', position: [-15, 0, 12.5] },
    { item: 'breacherAmmo', position: [0, -5, -21] },
    { item: 'arc9Ammo', position: [15, 0, 3.4] },
    { item: 'arc9Ammo', position: [-17, 0, -29] },
    { item: 'foundryAmmo', position: [28, 6, -22] },
    { item: 'foundryAmmo', position: [21.5, 0, -15.5] },
    // Reward for whoever takes the broken bridge.
    { item: 'armorLight', position: [17.4, 6, -31.8] },
  ],
  targets: [
    { position: [-11.5, 6, 21.6], moveTo: [-4.5, 6, 21.6], period: 5, health: 100 },
    { position: [6.5, 6, 21.6], health: 100 },
    { position: [-6, 0, 24.6], moveTo: [6, 0, 24.6], period: 6, health: 100 },
    { position: [14.5, 6, -10], moveTo: [14.5, 6, 6], period: 7, health: 100 },
    { position: [-6, 0, -14], moveTo: [6, 0, -14], period: 6, health: 100 },
    { position: [28, 6, 8], health: 100 },
    { position: [-22, 0, -14], health: 100 },
    { position: [-9, 0, -31.4], moveTo: [2.5, 0, -31.4], period: 5, health: 100 },
    { position: [0, -5, -18], health: 100 },
  ],
  areas: [
    { name: 'THE PIT', volume: { min: [-5.5, -20, -5.5], max: [5.5, -1, 5.5] } },
    { name: 'MAINTENANCE', volume: { min: [-30, -8, -37.5], max: [30, -0.5, 37.5] } },
    { name: 'REACTOR', volume: { min: [-17, -1, -19], max: [17, 18, 19] } },
    { name: 'FOUNDRY', volume: { min: [17, -1, -19], max: [30, 18, 19] } },
    { name: 'COOLING', volume: { min: [-30, -1, -19], max: [-17, 18, 19] } },
    { name: 'TRANSFER', volume: { min: [-30, -1, -37.5], max: [30, 18, -19] } },
    { name: 'UPPER DECK', volume: { min: [-30, -1, 19], max: [30, 18, 37.5] } },
  ],
  // Cut in the middle of the walls, then of the floor, and below at the mouths of the tunnels.
  // Run `pnpm room` after changing them.
  rooms: [
    {
      id: 'sector-09-reactor',
      volumes: [
        { min: [-17, -0.5, -19], max: [17, 18.5, 19] },
        { min: [-14, -19.5, -14], max: [14, -0.5, 14] },
      ],
      reflections: [9, 4, 9],
    },
    {
      id: 'sector-09-foundry',
      volumes: [{ min: [17, -0.5, -19], max: [30.5, 12.5, 19] }],
      reflections: [23.5, 3, -11.5],
    },
    {
      id: 'sector-09-cooling',
      volumes: [{ min: [-30.5, -0.5, -19], max: [-17, 12.5, 19] }],
      reflections: [-23, 3, -11],
    },
    {
      id: 'sector-09-transfer',
      volumes: [{ min: [-30.5, -0.5, -38], max: [30.5, 11.5, -19] }],
      reflections: [1, 3.4, -29],
    },
    {
      id: 'sector-09-deck',
      volumes: [{ min: [-30.5, -0.5, 19], max: [30.5, 13.5, 38] }],
      reflections: [-17, 7.6, 30],
    },
    {
      id: 'sector-09-maintenance',
      volumes: [
        { min: [-25, -5.5, -3.5], max: [-14, -0.5, 15] },
        { min: [14, -5.5, -9.5], max: [25.5, -0.5, -4.5] },
        { min: [-3, -5.5, -27.5], max: [3, -0.5, -14] },
      ],
      reflections: [-19, -3.2, 0],
    },
  ],
  reflections: [9, 4, 9],
  menuCamera: [
    { position: [-9.5, 7.8, 11.6], target: [4, 4.5, -3] },
    { position: [2, 4.2, 12.4], target: [2, 5.5, -4] },
    { position: [10, 3, 9], target: [-4, 5.5, -3] },
    { position: [10.2, 7.8, 0], target: [-6, 4.5, 1] },
    { position: [9, 9.2, -9.5], target: [-3, 4.5, 3] },
    { position: [0, 3.4, -14], target: [-2, 5.5, 4] },
    { position: [-10, 2.6, -8.5], target: [4, 5.5, 2] },
    { position: [-10.4, 4, 3], target: [5, 5, -1] },
  ],
}

function shell(): void {
  // Outer walls.
  b.box('concrete', [-32, -30], [-1, 20], [-39.5, 39.5])
  b.box('concrete', [30, 32], [-1, 20], [-39.5, 39.5])
  b.box('concrete', [-30, 30], [-1, 20], [-39.5, -37.5])
  b.box('concrete', [-30, 30], [-1, 20], [37.5, 39.5])

  // Ceilings fill the rock above the lower halls.
  b.box('concreteDark', [-18, 18], [18, 20], [-20, 20])
  b.box('concreteDark', [-30, -18], [12, 20], [-20, 20])
  b.box('concreteDark', [18, 30], [12, 20], [-20, 20])
  b.box('concreteDark', [-30, 30], [11, 20], [-37.5, -20])
  b.box('concreteDark', [-30, 30], [13, 20], [20, 37.5])

  // Walls around the reactor chamber, extended north and south across the whole complex.
  const sideDoors = [
    { along: [-12, -7], y: [0, 4] },
    { along: [7, 12], y: [0, 4] },
    { along: [-2.5, 2.5], y: [6, 9.4] },
  ] as const
  b.wall('concrete', 'z', [-18, -16], [-18, 18], [0, 18], [...sideDoors])
  b.wall('concrete', 'z', [16, 18], [-18, 18], [0, 18], [...sideDoors])
  b.wall(
    'concrete',
    'x',
    [-20, -18],
    [-30, 30],
    [0, 18],
    [
      { along: [-25, -20], y: [0, 4] },
      { along: [-14, -10], y: [6, 9.2] },
      { along: [-4, 4], y: [0, 4.6] },
      { along: [21, 26], y: [0, 4] },
      { along: [26.5, 29.5], y: [6, 9] },
    ],
  )
  b.wall(
    'concrete',
    'x',
    [18, 20],
    [-30, 30],
    [0, 18],
    [
      { along: [-29.5, -26.5], y: [6, 9] },
      { along: [-25, -20], y: [0, 4] },
      { along: [-10.5, -5.5], y: [0, 4] },
      { along: [-3, 3], y: [6, 9.6] },
      { along: [5.5, 10.5], y: [0, 4] },
      { along: [20, 25], y: [0, 4] },
      { along: [26.5, 29.5], y: [6, 9] },
    ],
  )

  // Main floor slabs, one meter thick. Holes: the pit, COOLING stairs, FOUNDRY and TRANSFER shafts.
  b.slabWithOctagonalHole('concreteFloor', [18, 20], 8, 3.3, [-1, 0])
  b.box('concreteFloor', [-30, -24], [-1, 0], [-20, 20])
  b.box('concreteFloor', [-20, -18], [-1, 0], [-20, 20])
  b.box('concreteFloor', [-24, -20], [-1, 0], [-20, 4])
  b.box('concreteFloor', [-24, -20], [-1, 0], [14, 20])
  b.box('concreteFloor', [18, 21], [-1, 0], [-20, 20])
  b.box('concreteFloor', [25, 30], [-1, 0], [-20, 20])
  b.box('concreteFloor', [21, 25], [-1, 0], [-20, -9])
  b.box('concreteFloor', [21, 25], [-1, 0], [-5, 20])
  b.box('concreteFloor', [-30, -2.5], [-1, 0], [-37.5, -20])
  b.box('concreteFloor', [2.5, 30], [-1, 0], [-37.5, -20])
  b.box('concreteFloor', [-2.5, 2.5], [-1, 0], [-37.5, -27])
  b.box('concreteFloor', [-2.5, 2.5], [-1, 0], [-22, -20])
  b.box('concreteFloor', [-30, 30], [-1, 0], [20, 37.5])

  // Painted hazard bands around the holes.
  b.octagonalBand('hazard', 8, 3.3, 0.45, [0, 0.012])
  b.holeBand([21, 25], [-9, -5])
  b.holeBand([-2.5, 2.5], [-27, -22])
}

/** MAINTENANCE: a ring around the pit plus three tunnels, carved out of solid blocks. */
function underground(): void {
  const rock = [-8, -1] as const
  const wall = 'concreteDark'
  b.box(wall, [-32, -25], rock, [-39.5, 39.5])
  b.box(wall, [-25, -14], rock, [-39.5, -3])
  b.box(wall, [-25, -24], rock, [-3, 14])
  b.box(wall, [-20, -14], rock, [3, 39.5])
  b.box(wall, [-25, -20], rock, [14, 39.5])
  b.box(wall, [-14, 14], rock, [14, 39.5])
  b.box(wall, [-14, -2.5], rock, [-39.5, -14])
  b.box(wall, [2.5, 14], rock, [-39.5, -14])
  b.box(wall, [-2.5, 2.5], rock, [-39.5, -27])
  b.box(wall, [14, 25], rock, [-39.5, -9])
  b.box(wall, [14, 25], rock, [-5, 39.5])
  b.box(wall, [25, 32], rock, [-39.5, 39.5])

  const floor = [-8, -5] as const
  b.box('concreteFloor', [-24, -14], floor, [-3, 3])
  b.box('concreteFloor', [-24, -20], floor, [3, 14])
  b.box('concreteFloor', [14, 25], floor, [-9, -5])
  b.box('concreteFloor', [-2.5, 2.5], floor, [-27, -14])
  // The inner ring goes all the way down: its inside faces are the walls of the pit.
  b.slabWithOctagonalHole('concreteFloor', [14, 14], 5.5, 2.3, [-19, -5])
  b.octagonalBand('hazard', 5.5, 2.3, 0.35, [-5, -4.988])
  b.box('concreteDark', [-6, 6], [-19, -17.5], [-6, 6])

  b.slope('stairs', 'concrete', [-24, -20], [-5, 0], [4, 14], '+z', 20)

  // Pillars carrying the main slab.
  for (const x of [-10.5, 10.5]) {
    for (const z of [-10.5, 10.5]) {
      b.column('concrete', [x, z], [-5, -1], 0.75)
      b.column('hazard', [x, z], [-4.2, -3.6], 0.78, 8, true)
    }
  }

  // Pump blocks give cover between the tunnels and the ring.
  b.box('rust', [10.5, 13.4], [-5, -3.4], [1, 5])
  b.column('steel', [12, 2], [-3.4, -2.7], 0.6, 12, true)
  b.column('steel', [12, 4], [-3.4, -2.7], 0.6, 12, true)
  b.pipe('rust', 0.22, [12, -2.7, 2], [12, -1.5, 2], [12, -1.5, -4.4])
  b.box('paintedSteel', [-6, -3], [-5, -3.2], [11.6, 13.6])
  b.pipe('steel', 0.3, [-13.5, -1.5, -13.4], [13.5, -1.5, -13.4])
  b.pipe('rust', 0.18, [-13.5, -2.1, -13.6], [13.5, -2.1, -13.6])
  b.pipe('steel', 0.26, [-13.4, -1.5, 3.6], [-13.4, -1.5, 13.4], [13.4, -1.5, 13.4])
  b.pipe('rust', 0.2, [-24, -1.4, -2.6], [-14, -1.4, -2.6])
  b.pipe('steel', 0.2, [14, -1.4, -5.4], [25, -1.4, -5.4])

  // Steel ribs mark the tunnel mouths.
  for (const x of [-14.3, -18]) {
    b.decor('steel', [x - 0.2, x + 0.2], [-5, -1.3], [2.75, 3])
    b.decor('steel', [x - 0.2, x + 0.2], [-5, -1.3], [-3, -2.75])
    b.decor('steel', [x - 0.2, x + 0.2], [-1.3, -1], [-3, 3])
  }
  for (const x of [14.3, 18, 20.8]) {
    b.decor('steel', [x - 0.2, x + 0.2], [-5, -1.3], [-5.25, -5])
    b.decor('steel', [x - 0.2, x + 0.2], [-5, -1.3], [-9, -8.75])
    b.decor('steel', [x - 0.2, x + 0.2], [-1.3, -1], [-9, -5])
  }
  for (const z of [-14.3, -18, -21.8]) {
    b.decor('steel', [-2.5, -2.25], [-5, -1.3], [z - 0.2, z + 0.2])
    b.decor('steel', [2.25, 2.5], [-5, -1.3], [z - 0.2, z + 0.2])
    b.decor('steel', [-2.5, 2.5], [-1.3, -1], [z - 0.2, z + 0.2])
  }

  b.tube('x', [0, -1.3, -11], 4, LIGHT_NEUTRAL, 13, 13, 'glowWhite')
  b.tube('x', [0, -1.3, 11], 4, LIGHT_NEUTRAL, 13, 13, 'glowWhite')
  b.tube('z', [-11, -1.3, 0], 3, LIGHT_COLD, 12, 13, 'glowCold')
  b.tube('z', [11.5, -1.3, -7], 3, LIGHT_NEUTRAL, 12, 13, 'glowWhite')
  b.tube('x', [-19, -1.3, 0], 3, LIGHT_COLD, 11, 12, 'glowCold')
  b.tube('x', [17, -1.3, -7], 2.4, LIGHT_ORANGE, 12, 11, 'glowOrange')
  b.tube('z', [0, -1.3, -18], 3, LIGHT_NEUTRAL, 11, 12, 'glowWhite')
  b.lamp([-24, -2.4, 8], [1, 0], LIGHT_COLD, 7, 10, 'glowCold')
  b.lamp([-14, -2.2, -9], [1, 0], LIGHT_RED, 5, 9, 'glowRed')
  b.lamp([14, -2.2, 9], [-1, 0], LIGHT_RED, 5, 9, 'glowRed')
  // Faint glow rising from the bottom of the pit.
  b.lights.push({ position: [4.3, -16, 0], color: LIGHT_RED, intensity: 26, range: 15 })
  b.lights.push({ position: [-4.3, -16, 0], color: LIGHT_RED, intensity: 26, range: 15 })
}

/** Central chamber: corner pillars, concrete frame, ring walkway and two bridges. */
function reactorChamber(): void {
  const pillar = 12.4
  for (const x of [-pillar, pillar]) {
    for (const z of [-pillar, pillar]) {
      b.column('concrete', [x, z], [0, 18], 1.35)
      b.column('concreteDark', [x, z], [0, 0.55], 1.75)
      b.column('hazard', [x, z], [1.5, 2.1], 1.38, 8, true)
      b.column('steel', [x, z], [10.6, 11.4], 1.5, 8, true)
    }
    b.box('concreteDark', [x - 0.9, x + 0.9], [14.4, 16.4], [-11.2, 11.2])
    b.box('concreteDark', [-11.2, 11.2], [14.4, 16.4], [x - 0.9, x + 0.9])
    // Buttresses tying the frame to the walls.
    for (const z of [-pillar, pillar]) {
      b.box(
        'concreteDark',
        [Math.min(x, Math.sign(x) * 16), Math.max(x, Math.sign(x) * 16)],
        [14.7, 16.1],
        [z - 0.6, z + 0.6],
      )
      b.box(
        'concreteDark',
        [x - 0.6, x + 0.6],
        [14.7, 16.1],
        [Math.min(z, Math.sign(z) * 18), Math.max(z, Math.sign(z) * 18)],
      )
    }
  }

  // Vertical concrete fins on the upper walls.
  for (const side of [-1, 1]) {
    const wx = [Math.min(side * 16, side * 15.3), Math.max(side * 16, side * 15.3)] as const
    for (const z of [-15.5, -9, -5.5, 5.5, 9, 15.5])
      b.box('concreteDark', wx, [9.8, 18], [z - 0.45, z + 0.45])
    const wz = [Math.min(side * 18, side * 17.3), Math.max(side * 18, side * 17.3)] as const
    for (const x of [-15.4, -8.6, 8.6, 15.4]) b.box('concreteDark', [x - 0.45, x + 0.45], [9.8, 18], wz)
  }

  // Upper ring walkway with corbels and edge beams.
  const deck = [5.6, 6] as const
  b.box('grate', [-16, 16], deck, [-18, -15])
  b.box('grate', [-16, 16], deck, [15, 18])
  b.box('grate', [-16, -13], deck, [-15, 15])
  b.box('grate', [13, 16], deck, [-15, 15])
  b.decor('paintedSteel', [-13.12, 13.12], [5.3, 6.03], [-15, -14.86])
  b.decor('paintedSteel', [-13.12, 13.12], [5.3, 6.03], [14.86, 15])
  b.decor('paintedSteel', [-13, -12.86], [5.3, 6.03], [-14.9, 14.9])
  b.decor('paintedSteel', [12.86, 13], [5.3, 6.03], [-14.9, 14.9])
  for (const z of [-14, -5, 0, 5, 14]) {
    b.decor('concreteDark', [-16, -13.6], [4.9, 5.6], [z - 0.3, z + 0.3])
    b.decor('concreteDark', [13.6, 16], [4.9, 5.6], [z - 0.3, z + 0.3])
  }
  for (const x of [-12, 4.8, -4.8, 12]) {
    b.decor('concreteDark', [x - 0.3, x + 0.3], [4.9, 5.6], [-18, -15.6])
    b.decor('concreteDark', [x - 0.3, x + 0.3], [4.9, 5.6], [15.6, 18])
  }

  // Suspended bridges to the reactor collar.
  for (const [x0, x1] of [
    [-13, -5.6],
    [5.6, 13],
  ] as const) {
    b.box('grate', [x0, x1], [5.7, 6], [-1.4, 1.4])
    b.decor('paintedSteel', [x0, x1], [5.45, 6.03], [-1.5, -1.38])
    b.decor('paintedSteel', [x0, x1], [5.45, 6.03], [1.38, 1.5])
    const middle = (x0 + x1) / 2
    for (const z of [-1.44, 1.44]) b.cylinder('steel', [middle, 6, z], [middle, 18, z], 0.05, 6, true)
  }

  // Pipes and conduits running around the chamber.
  b.pipe('rust', 0.3, [-15.2, 3.2, -6.4], [-15.2, 3.2, 6.4])
  b.pipe('steel', 0.18, [-15.5, 2.5, -6.4], [-15.5, 2.5, 6.4])
  b.pipe('steel', 0.3, [15.2, 3.2, -6.4], [15.2, 3.2, 6.4])
  b.pipe('rust', 0.18, [15.5, 2.5, -6.4], [15.5, 2.5, 6.4])
  b.pipe('steel', 0.35, [-14.4, 0, -16.8], [-14.4, 5.6, -16.8])
  b.pipe('rust', 0.35, [14.4, 0, 16.8], [14.4, 5.6, 16.8])

  // Low concrete blocks: cover, and something to trick-jump from.
  b.box('concreteDark', [-15.8, -13.4], [0, 1.1], [-2.4, 0])
  b.box('concreteDark', [13.4, 15.8], [0, 1.1], [-0.6, 1.8])

  for (const [x, z] of [
    [-7.2, 0],
    [7.2, 0],
  ] as const) {
    b.tube('z', [x, 17.4, z], 14, LIGHT_COLD, 300, 32, 'glowCold')
  }
  b.tube('x', [0, 17.4, 15.2], 12, LIGHT_COLD, 130, 26, 'glowCold')
  b.tube('x', [0, 17.4, -15.2], 12, LIGHT_COLD, 130, 26, 'glowCold')
  // Red emergency lighting under the walkway.
  for (const z of [-15.6, 15.6]) {
    b.lamp([-16, 4.4, z], [1, 0], LIGHT_RED, 12, 13, 'glowRed')
    b.lamp([16, 4.4, z], [-1, 0], LIGHT_RED, 12, 13, 'glowRed')
  }
  for (const z of [-5.5, 5.5]) {
    b.lamp([-16, 4.6, z], [1, 0], LIGHT_NEUTRAL, 9, 12, 'glowWhite')
    b.lamp([16, 4.6, z], [-1, 0], LIGHT_NEUTRAL, 9, 12, 'glowWhite')
  }
  for (const x of [-7.4, 7.4]) b.lamp([x, 4.4, -18], [0, 1], LIGHT_NEUTRAL, 9, 12, 'glowWhite')
  b.lamp([0, 4.2, 18], [0, -1], LIGHT_NEUTRAL, 10, 12, 'glowWhite')
}

/** The landmark: a segmented steel cylinder rising out of the pit around two exposed cores. */
function reactorCore(): void {
  const center = [0, 0] as const
  b.column('steel', center, [-18, 0.2], 3, 24)
  b.column('paintedSteel', center, [0.2, 0.8], 3.4, 24)
  b.column('glowOrange', center, [0.8, 4.8], 2, 24)
  b.column('paintedSteel', center, [4.8, 5.4], 3.4, 24)
  b.column('steel', center, [5.4, 11], 3, 24)
  b.column('paintedSteel', center, [11, 11.6], 3.5, 24)
  b.column('glowOrange', center, [11.6, 14], 1.7, 24)
  b.column('paintedSteel', center, [14, 14.6], 3.5, 24)
  b.column('steel', center, [14.6, 18], 3.1, 24)
  for (const y of [-12, -8, -4, -1.6]) b.column('rust', center, [y, y + 0.35], 3.25, 24, true)
  for (const y of [7.6, 9.2]) b.column('rust', center, [y, y + 0.3], 3.25, 24, true)

  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    b.column('steel', [c * 2.95, s * 2.95], [0.8, 4.8], 0.2, 8)
    b.column('steel', [c * 2.95, s * 2.95], [11.6, 14], 0.2, 8)
    // Brackets below the collar and tension rods above it.
    b.cylinder('steel', [c * 3, 3.9, s * 3], [c * 5.6, 5.6, s * 5.6], 0.13, 8, true)
    b.cylinder('steel', [c * 5.95, 6, s * 5.95], [c * 5.95, 18, s * 5.95], 0.05, 6, true)
  }

  // Collar platform at bridge level.
  b.ring('grate', center, 2.9, 6.4, [5.65, 6], 8)
  b.ring('paintedSteel', center, 6.4, 6.55, [5.4, 6.03], 8, true)
  b.ring('hazard', center, 3, 3.35, [6, 6.015], 24, true)

  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4
    const at = (radius: number, y: number) => [Math.cos(angle) * radius, y, Math.sin(angle) * radius] as const
    b.lights.push({ position: at(3.7, 1.4), to: at(3.7, 4.4), color: LIGHT_ORANGE, intensity: 26, range: 22 })
    b.lights.push({ position: at(3.8, 12.8), color: LIGHT_ORANGE, intensity: 24, range: 18 })
  }
}

/** FOUNDRY (east): furnace wall, casting crane, gallery reached by a staircase. */
function foundry(): void {
  b.box('rust', [18, 20.5], [0, 4.6], [-4.4, 6.4])
  b.box('steel', [18, 20.8], [4.6, 5], [-4.7, 6.7])
  for (const z of [-3.2, -0.4, 2.4, 5.2]) {
    b.decor('steel', [20.5, 20.72], [0.5, 2.4], [z - 0.95, z + 0.95])
    b.decor('glowOrange', [20.72, 20.76], [0.9, 1.9], [z - 0.65, z + 0.65])
    for (const bar of [-0.35, 0, 0.35]) {
      b.decor('steel', [20.76, 20.84], [0.8, 2], [z + bar - 0.05, z + bar + 0.05])
    }
    b.lights.push({ position: [21.3, 1.4, z], color: LIGHT_ORANGE, intensity: 11, range: 13 })
  }
  for (const z of [-3.5, 3.4, 5.4]) b.column('rust', [19.2, z], [5, 12], 0.55, 14)

  const deck = [5.6, 6] as const
  b.slope('stairs', 'concrete', [22.5, 25.5], [0, 6], [2, 12], '-z', 24)
  b.box('grate', [26, 30], deck, [-18, 18])
  b.box('grate', [18, 26], deck, [-2, 2])
  b.decor('paintedSteel', [25.88, 26], [5.3, 6.03], [-18, -2])
  b.decor('paintedSteel', [25.88, 26], [5.3, 6.03], [2, 18])
  b.decor('paintedSteel', [18, 26], [5.3, 6.03], [-2.12, -2])
  b.decor('paintedSteel', [18, 22.5], [5.3, 6.03], [2, 2.12])
  for (const z of [-15, -9, -3, 14.5]) {
    b.box('steel', [26, 26.35], [0, 5.6], [z - 0.17, z + 0.17])
    b.decor('hazard', [25.97, 26.38], [0.8, 1.4], [z - 0.2, z + 0.2])
  }

  // Overhead crane carrying a crucible.
  b.box('paintedSteel', [18, 30], [10.4, 11.2], [9, 9.6])
  b.box('paintedSteel', [18, 30], [10.4, 11.2], [11, 11.6])
  b.box('steel', [20, 22], [10.1, 11.4], [8.9, 11.7])
  b.cylinder('rust', [21, 6.4, 10.3], [21, 8.3, 10.3], 1.1, 16)
  b.cylinder('glowOrange', [21, 8.3, 10.3], [21, 8.32, 10.3], 0.95, 16, true)
  b.cylinder('steel', [21, 8.3, 9.3], [21, 10.1, 9.3], 0.06, 6, true)
  b.cylinder('steel', [21, 8.3, 11.3], [21, 10.1, 11.3], 0.06, 6, true)
  b.lights.push({ position: [21, 9.2, 10.3], color: LIGHT_ORANGE, intensity: 9, range: 10 })

  b.box('paintedSteel', [27.4, 29.6], [0, 2.4], [7, 12])
  b.box('rust', [28, 29.6], [0, 1.2], [-3, -0.6])
  b.pipe('rust', 0.3, [29.6, 4.6, -17.6], [29.6, 4.6, 17.6])
  // Corrugated heat shield behind the machines.
  b.decor('corrugated', [29.95, 30], [0, 4.2], [-17.9, 17.9])
  b.decor('steel', [29.9, 30], [4.2, 4.3], [-17.9, 17.9])
  b.pipe('steel', 0.4, [18.6, 10.8, -17.4], [18.6, 10.8, 17.4])

  b.tube('z', [24, 11.6, -10], 7, LIGHT_NEUTRAL, 95, 20, 'glowWhite')
  b.tube('z', [24, 11.6, 5], 7, LIGHT_NEUTRAL, 95, 20, 'glowWhite')
  for (const z of [-12, 4]) b.lamp([30, 3.6, z], [-1, 0], LIGHT_ORANGE, 9, 12, 'glowOrange')
}

/** COOLING (west): long ramp, coolant tanks and the way down to MAINTENANCE. */
function cooling(): void {
  const deck = [5.6, 6] as const
  b.slope('ramp', 'concrete', [-30, -26], [0, 6], [-16, -2], '+z')
  b.box('grate', [-30, -26], deck, [-2, 18])
  b.box('grate', [-26, -18], deck, [-2, 2])
  b.decor('paintedSteel', [-26, -25.88], [5.3, 6.03], [2, 18])
  b.decor('paintedSteel', [-26, -18], [5.3, 6.03], [-2.12, -2])
  b.decor('paintedSteel', [-26, -18], [5.3, 6.03], [2, 2.12])
  for (const z of [5, 11, 16.5]) {
    b.box('steel', [-26.35, -26], [0, 5.6], [z - 0.17, z + 0.17])
    b.decor('hazard', [-26.38, -25.97], [0.8, 1.4], [z - 0.2, z + 0.2])
  }

  // Curbs around the stairwell are low enough to walk over.
  b.box('hazard', [-24.25, -24], [0, 0.22], [3.75, 14])
  b.box('hazard', [-20, -19.75], [0, 0.22], [3.75, 14])
  b.box('hazard', [-24, -20], [0, 0.22], [3.75, 4])

  for (const z of [-4.3, 0]) {
    b.column('paintedSteel', [-20.3, z], [0.3, 4.6], 1.5, 20)
    b.column('steel', [-20.3, z], [0, 0.3], 1.7, 20)
    b.column('steel', [-20.3, z], [4.6, 5], 1.2, 20)
    for (const y of [1.4, 3.4]) b.column('steel', [-20.3, z], [y, y + 0.16], 1.56, 20, true)
  }
  b.cylinder('paintedSteel', [-28.2, 1.7, 4], [-28.2, 1.7, 12.5], 1.25, 20)
  for (const z of [5, 8.25, 11.5]) b.box('concreteDark', [-29.5, -26.9], [0, 0.9], [z - 0.3, z + 0.3])

  b.pipe('steel', 0.38, [-18.7, 9.8, -17.4], [-18.7, 9.8, 17.4])
  b.pipe('paintedSteel', 0.26, [-18.6, 8.9, -17.4], [-18.6, 8.9, 17.4])
  b.pipe('steel', 0.3, [-20.3, 5, 0], [-20.3, 5.4, 0])
  b.pipe('paintedSteel', 0.34, [-29.5, 10.6, -17.4], [-29.5, 10.6, 17.4])
  b.pipe('paintedSteel', 0.24, [-28.2, 2.9, 12], [-28.2, 4.9, 12], [-28.2, 4.9, 17.8])
  b.fanHousing('z', -24, 8.7, -18, 1, 1.6)

  // Tiled walls: the only hall that was ever meant to be clean.
  tiledWall([-30, -29.96], [-17.96, 17.96])
  for (const [z0, z1] of [
    [-17.96, -12.4],
    [-6.6, 6.6],
    [12.4, 17.96],
  ] as const)
    tiledWall([-18.04, -18], [z0, z1])
  for (const z of [
    [-18, -17.96],
    [17.96, 18],
  ] as const) {
    tiledWall([-29.96, -25.4], z)
    tiledWall([-19.6, -18.04], z)
  }

  b.tube('z', [-24, 11.6, -9], 8, LIGHT_COLD, 105, 20, 'glowCold')
  b.tube('z', [-23, 11.6, 9], 8, LIGHT_COLD, 105, 20, 'glowCold')
  for (const z of [3, 14]) b.lamp([-30, 4.4, z], [1, 0], LIGHT_COLD, 8, 11, 'glowCold')
}

function tiledWall(x: readonly [number, number], z: readonly [number, number]): void {
  b.decor('tile', x, [0, 3.2], z)
  const grow = ([a, c]: readonly [number, number]) =>
    c - a < 0.1 ? ([a - 0.03, c + 0.03] as const) : ([a, c] as const)
  b.decor('steel', grow(x), [3.2, 3.3], grow(z))
}

/** TRANSFER (north): freight hall with the teleporter gate and an upper gantry. */
function transfer(): void {
  const deck = [5.6, 6] as const
  b.box('grate', [-14, 14], deck, [-37.5, -33])
  b.box('grate', [-14, -10], deck, [-33, -20])
  b.box('grate', [26, 30], deck, [-24, -20])
  b.decor('paintedSteel', [-10, 14], [5.3, 6.03], [-33, -32.88])
  b.decor('paintedSteel', [-10, -9.88], [5.3, 6.03], [-32.9, -20])
  b.decor('paintedSteel', [-14.12, -14], [5.3, 6.03], [-37.5, -20])
  b.decor('paintedSteel', [25.88, 26], [5.3, 6.03], [-30.6, -20])
  b.decor('paintedSteel', [26, 30], [5.3, 6.03], [-33.12, -33])
  b.slope('stairs', 'concrete', [14, 24.5], [0, 6], [-37.5, -34.2], '-x', 24)
  for (const x of [-13.7, -4, 4, 13.6]) b.column('concrete', [x, -33.8], [0, 5.6], 0.5)
  for (const z of [-27, -22]) b.column('concrete', [-13.4, z], [0, 5.6], 0.5)

  // Freight containers.
  b.container([-20, -14.6], [0, 2.6], [-26.4, -24])
  b.container([6, 11.4], [0, 2.6], [-30.4, -28])
  b.container([7, 12.4], [2.6, 5.2], [-30.2, -27.8])
  b.container([17, 19.4], [0, 2.6], [-28, -22.6])

  // Teleporter gate.
  b.box('concreteDark', [-27.6, -26.6], [0, 4.6], [-35, -33.4])
  b.box('concreteDark', [-23.4, -22.4], [0, 4.6], [-35, -33.4])
  b.box('concreteDark', [-27.6, -22.4], [3.6, 5], [-35, -33.4])
  b.decor('hazard', [-27.62, -22.38], [4.6, 4.8], [-35.02, -33.38])
  for (const x of [-26.6, -23.46]) b.decor('glowCold', [x, x + 0.06], [0.2, 3.5], [-34.4, -34])
  b.lights.push({ position: [-25, 1.8, -32.9], color: LIGHT_COLD, intensity: 20, range: 13 })
  b.lights.push({ position: [-25, 1.8, -35.5], color: LIGHT_COLD, intensity: 8, range: 7 })

  // Pilasters and ceiling beams.
  for (const x of [-29, -21, -15.5]) b.box('concreteDark', [x - 0.6, x + 0.6], [0, 9.8], [-37.5, -36.9])
  for (const z of [-31, -24.8]) b.box('concreteDark', [-30, -29.4], [0, 11], [z - 0.6, z + 0.6])
  for (const x of [-22, -7, 7, 22]) b.box('concreteDark', [x - 0.6, x + 0.6], [9.8, 11], [-37.5, -20])
  b.pipe('steel', 0.35, [-29.4, 8.6, -21], [29.4, 8.6, -21])
  b.pipe('rust', 0.22, [-29.4, 7.8, -20.6], [29.4, 7.8, -20.6])
  b.fanHousing('x', -28, 8.5, 30, -1, 1.8)

  // The bridge from the gantry to the FOUNDRY exit has lost its middle: a running jump crosses it.
  b.box('grate', [26, 30], deck, [-33, -24])
  b.box('grate', [23, 26], deck, [-33, -30.6])
  b.box('grate', [14, 18.4], deck, [-33, -30.6])
  for (const z of [-33.05, -30.67]) {
    b.decor('paintedSteel', [14, 18.4], [5.3, 6.03], [z, z + 0.12])
    b.decor('paintedSteel', [23, 26], [5.3, 6.03], [z, z + 0.12])
  }
  for (const x of [18.3, 23]) b.decor('hazard', [x, x + 0.1], [5.4, 6.04], [-33, -30.6])
  // Bent beams where it broke off.
  for (const z of [-32.6, -31]) {
    b.cylinder('rust', [18.3, 5.7, z], [19.5, 5.1, z], 0.07, 6, true)
    b.cylinder('rust', [23.1, 5.7, z], [22.2, 4.9, z + 0.2], 0.07, 6, true)
  }
  for (const [x, z] of [
    [14.6, -31.8],
    [25.6, -31.8],
  ] as const) {
    for (const side of [-1.15, 1.15]) b.cylinder('steel', [x, 6, z + side], [x, 11, z + side], 0.05, 6, true)
  }
  b.box('steel', [26, 26.35], [0, 5.6], [-29.2, -28.86])

  for (const x of [-14.5, 0, 14.5]) b.tube('x', [x, 10.6, -28.5], 8, LIGHT_NEUTRAL, 80, 21, 'glowWhite')
  b.lamp([30, 3.4, -33], [-1, 0], LIGHT_RED, 9, 12, 'glowRed')
  b.lamp([-30, 3.4, -23], [1, 0], LIGHT_RED, 9, 12, 'glowRed')
  for (const x of [-8, 8]) b.lamp([x, 4.6, -37.5], [0, 1], LIGHT_NEUTRAL, 8, 10, 'glowWhite')
}

/** UPPER DECK (south): the widest hall, for long strafe runs and long sightlines. */
function upperDeck(): void {
  const deck = [5.5, 6] as const
  b.box('concreteFloor', [-14, 14], deck, [26, 37.5])
  b.box('grate', [-30, 30], deck, [20, 23.2])
  b.box('grate', [-3, 3], deck, [23.2, 26])
  b.decor('hazard', [-14, -3], [5.45, 6.02], [25.9, 26])
  b.decor('hazard', [3, 14], [5.45, 6.02], [25.9, 26])
  b.decor('paintedSteel', [-30, -3], [5.2, 6.03], [23.2, 23.32])
  b.decor('paintedSteel', [3, 30], [5.2, 6.03], [23.2, 23.32])
  b.slope('ramp', 'concrete', [-26, -14], [0, 6], [32, 37.5], '+x')
  b.slope('stairs', 'concrete', [14, 25], [0, 6], [33, 37.5], '-x', 24)

  for (const x of [-12.6, -4.6, 4.6, 12.6]) {
    for (const z of [27.4, 35]) {
      b.column('concrete', [x, z], [0, 5.5], 0.7)
      b.column('hazard', [x, z], [0.9, 1.4], 0.73, 8, true)
    }
  }
  for (const x of [-26, -16, 16, 26]) b.column('concrete', [x, 22.6], [0, 5.5], 0.45)
  b.container([18, 23.4], [0, 2.6], [25.4, 27.8])
  b.box('concreteDark', [-20, -17], [0, 1.2], [25, 27])

  // Two heavy portal frames span the hall.
  for (const x of [-15.5, 15.5]) {
    b.box('concreteDark', [x - 0.9, x + 0.9], [11, 13], [20, 37.5])
    b.box('concreteDark', [x - 0.9, x + 0.9], [6, 11], [36.6, 37.5])
  }
  for (const x of [-22, -9.5, -6, 6, 9.5, 22])
    b.box('concreteDark', [x - 0.45, x + 0.45], [9.8, 13], [20, 20.6])
  for (const z of [22.5, 30.5]) {
    b.box('concreteDark', [-30, -29.5], [6.8, 13], [z - 0.5, z + 0.5])
    b.box('concreteDark', [29.5, 30], [6.8, 13], [z - 0.5, z + 0.5])
  }
  b.pipe('rust', 0.32, [-29.4, 9.4, 37], [-17, 9.4, 37])
  b.pipe('steel', 0.32, [17, 9.4, 37], [29.4, 9.4, 37])

  for (const x of [-22, 0, 22]) b.tube('x', [x, 12.5, 28], 8, LIGHT_NEUTRAL, 88, 23, 'glowWhite')
  for (const x of [-9, 0]) b.lamp([x, 4.4, 37.5], [0, -1], LIGHT_RED, 13, 13, 'glowRed')
  blastDoor(-1, 28)
  blastDoor(1, 28.5)
  for (const x of [-14, 0, 14]) b.lamp([x, 4.4, 20], [0, 1], LIGHT_NEUTRAL, 9, 11, 'glowWhite')
}

/** Sealed freight gate, 7 m wide. `side` is the sign of x of its wall. */
function blastDoor(side: 1 | -1, z: number): void {
  const wall = side * 30
  const depth = (far: number, near = 0) =>
    [
      Math.min(wall - side * near, wall - side * far),
      Math.max(wall - side * near, wall - side * far),
    ] as const
  for (const edge of [-1, 1]) {
    b.decor('concreteDark', depth(0.3), [0, 5.6], range(z + edge * 3.5, z + edge * 4.1))
    b.decor('hazard', depth(0.32), [0, 2.4], range(z + edge * 3.5, z + edge * 3.62))
    b.decor('corrugated', depth(0.1), [0, 5], range(z + edge * 0.06, z + edge * 3.5))
    b.decor('steel', depth(0.18), [0, 5], range(z + edge * 0.06, z + edge * 0.5))
    b.decor('glowRed', depth(0.36, 0.3), [2.6, 2.9], range(z + edge * 3.7, z + edge * 3.9))
  }
  for (const y of [0.3, 1.8, 3.3, 4.6]) b.decor('steel', depth(0.2), [y, y + 0.28], [z - 3.5, z + 3.5])
  b.decor('concreteDark', depth(0.36), [5, 5.9], [z - 4.1, z + 4.1])
  b.decor('hazard', depth(0.38), [5, 5.25], [z - 3.5, z + 3.5])
  b.cylinder('rust', [wall, 2.5, z], [wall - side * 0.26, 2.5, z], 0.6, 16, true)
  b.cylinder('steel', [wall, 2.5, z], [wall - side * 0.3, 2.5, z], 0.3, 8, true)
  b.lights.push({ position: [wall - side * 1.2, 5, z], color: LIGHT_ORANGE, intensity: 15, range: 14 })
}

/** Control desks, switch cabinets, conduits and cables: what kept the complex running. */
function machinery(): void {
  // Two control desks on the ring walkway, under their monitors.
  for (const side of [1, -1]) {
    const x = range(side * 4.4, side * 8.3)
    b.box('steel', x, [6, 6.85], range(side * 17.2, side * 18))
    b.decor('paintedSteel', x, [6.85, 6.93], range(side * 17.1, side * 18))
    for (let i = 0; i < 6; i++) {
      const at = side * (4.8 + i * 0.6)
      b.decor(
        i % 3 === 1 ? 'glowRed' : 'glowOrange',
        range(at, at + side * 0.12),
        [6.93, 6.95],
        range(side * 17.35, side * 17.42),
      )
      b.decor('concreteDark', range(at, at + side * 0.4), [6.93, 6.96], range(side * 17.55, side * 17.8))
    }
    for (const screen of [5.4, 7.3])
      b.decor(
        'concreteDark',
        range(side * (screen - 0.85), side * (screen + 0.85)),
        [7.3, 8.5],
        range(side * 17.93, side * 18),
      )
    b.lights.push({ position: [side * 6.4, 7.9, side * 17.2], color: LIGHT_COLD, intensity: 5, range: 7 })
  }
  b.decor('concreteDark', [-14, -13.94], [-3.45, -2.35], [6.8, 8.4])

  // Switch cabinets with their conduits. Thin enough to never hinder anyone sliding along the wall.
  b.cabinet('x', 16, -1, 13.4, 0)
  b.cabinet('x', -16, 1, -13.6, 0)
  b.cabinet('z', 20, 1, 4.2, 0)
  b.cabinet('z', -20, -1, -7.5, 0)
  b.cabinet('x', 30, -1, -30.5, 0)
  b.cabinet('x', 18, 1, 14.6, 0)

  // Cables hanging from the crane rails and below the main frame.
  for (const [x, z, y] of [
    [24.5, 9.3, 7.4],
    [26.8, 11.3, 6.9],
    [28.2, 9.3, 8],
  ] as const)
    b.cylinder('concreteDark', [x, y, z], [x, 10.4, z], 0.035, 5, true)
  for (const [x, z] of [
    [-9, 12.4],
    [-3.5, 12.4],
    [4, -12.4],
    [9.5, -12.4],
  ] as const) {
    b.cylinder('concreteDark', [x, 14.4, z], [x + 1.4, 12.9, z], 0.04, 5, true)
    b.cylinder('concreteDark', [x + 1.4, 12.9, z], [x + 2.8, 14.4, z], 0.04, 5, true)
  }
}

/** Painted names, sector codes and directions. */
function typography(): void {
  b.text('REACTOR', [0, 11.8, -17.98], SOUTH, 13, 2.8, PAINT_WHITE)
  b.text('09', [0, 12.4, 17.98], NORTH, 6.4, 4.6, PAINT_RED)
  b.text('FOUNDRY', [29.98, 8.7, -8], WEST, 11, 2.3, PAINT_ORANGE)
  b.text('COOLING', [-29.98, 8.4, 9], EAST, 11, 2.3, PAINT_COLD)
  b.text('TRANSFER', [0, 8.4, -37.48], SOUTH, 13, 2.3, PAINT_WHITE)
  b.text('UPPER DECK', [0, 9.3, 37.48], NORTH, 16, 2.6, PAINT_WHITE)
  b.text('MAINTENANCE', [6, -3, 13.98], NORTH, 8, 1.2, PAINT_YELLOW)
  b.text('M-01', [-13.98, -3, -7], EAST, 2.4, 1, PAINT_WHITE)

  b.text('THE PIT', [0, 0.02, 9.7], SKY, 4.4, 1.2, PAINT_RED, NORTH)
  b.text('THE PIT', [0, 0.02, -9.7], SKY, 4.4, 1.2, PAINT_RED, SOUTH)
  b.text('R-09', [-13.4, 0.02, 6], SKY, 3, 1.4, PAINT_WHITE, WEST)
  b.text('F-02', [23.5, 0.02, 15], SKY, 3, 1.4, PAINT_ORANGE, NORTH)
  b.text('C-03', [-23, 0.02, -13], SKY, 3, 1.4, PAINT_COLD, NORTH)
  b.text('T-04', [-6, 0.02, -23.5], SKY, 3, 1.4, PAINT_WHITE, NORTH)
  b.text('U-05', [-10, 0.02, 24.5], SKY, 3, 1.4, PAINT_WHITE, SOUTH)

  // Notices.
  b.text('GATE E', [29.62, 5.6, 28.5], WEST, 2.6, 0.45, PAINT_WHITE)
  b.text('GATE W', [-29.62, 5.6, 28], EAST, 2.6, 0.45, PAINT_WHITE)
  b.text('CONTROL', [6.35, 8.85, 17.98], NORTH, 2.2, 0.4, PAINT_YELLOW)
  b.text('CONTROL', [-6.35, 8.85, -17.98], SOUTH, 2.2, 0.4, PAINT_YELLOW)
  b.text('HOT METAL', [18.02, 5.4, 9.2], EAST, 2.8, 0.5, PAINT_YELLOW)
  b.text('NO LOAD', [16.2, 6.02, -31.8], SKY, 1.9, 0.7, PAINT_RED, NORTH)
  b.text('-600 M', [-18.02, 6.8, 5.5], WEST, 3, 0.9, PAINT_COLD)
  b.text('LEVEL -5', [2.4, -2.2, -18], WEST, 2, 0.4, PAINT_YELLOW)

  // Directions above the doors.
  b.text('COOLING', [-15.98, 4.75, -9.5], EAST, 3, 0.55, PAINT_COLD)
  b.text('COOLING', [-15.98, 4.75, 9.5], EAST, 3, 0.55, PAINT_COLD)
  b.text('FOUNDRY', [15.98, 4.75, -9.5], WEST, 3, 0.55, PAINT_ORANGE)
  b.text('FOUNDRY', [15.98, 4.75, 9.5], WEST, 3, 0.55, PAINT_ORANGE)
  b.text('UPPER DECK', [-8, 4.75, 17.98], NORTH, 3.6, 0.55, PAINT_WHITE)
  b.text('UPPER DECK', [8, 4.75, 17.98], NORTH, 3.6, 0.55, PAINT_WHITE)
  b.text('REACTOR', [-8, 4.75, 20.02], SOUTH, 3, 0.55, PAINT_WHITE)
  b.text('REACTOR', [8, 4.75, 20.02], SOUTH, 3, 0.55, PAINT_WHITE)
  b.text('REACTOR', [0, 5.6, -20.02], NORTH, 3.4, 0.7, PAINT_WHITE)
  b.text('REACTOR', [-18.02, 4.75, 9.5], WEST, 3, 0.55, PAINT_WHITE)
  b.text('REACTOR', [18.02, 5.4, -9.5], EAST, 3, 0.55, PAINT_WHITE)
}
