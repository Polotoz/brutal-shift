import { MapBuilder, quantize } from './builder.ts'
import {
  EAST,
  everywhere,
  facing,
  LIGHT_COLD,
  LIGHT_NEUTRAL,
  LIGHT_ORANGE,
  LIGHT_RED,
  NORTH,
  PAINT_COLD,
  PAINT_ORANGE,
  PAINT_RED,
  PAINT_WHITE,
  PAINT_YELLOW,
  range,
  SIDES,
  SKY,
  SOUTH,
  turned,
  turnedYaw,
  WEST,
  type Side,
} from './palette.ts'
import type { ItemSpawn, JumpPad, MapDefinition, SpawnPoint, TrainingTarget } from './types.ts'

/*
 * CRUSHER 63 — ore plant with a base in two opposite corners. For teams and flags.
 * Layout and intentions: docs/MAP_DESIGN.md.
 *
 * -Z is north. Floors: TRENCH y=-4, yards y=0, bases y=4, conveyor galleries and top of the CRUSHER y=7. The gameplay
 * is the same after half a turn: everything is described for the west, whose base is in the south, then turned. Run
 * `pnpm bake` after any change.
 */

const b = new MapBuilder()

crusher()
for (const side of SIDES) {
  ground(side)
  walls(side)
  conveyor(side)
  base(side)
  gallery(side)
  yard(side)
}
typography()

export const CRUSHER_63: MapDefinition = {
  id: 'crusher-63',
  name: 'CRUSHER 63',
  bounds: { min: [-46, -6, -28], max: [46, 18, 28] },
  brushes: quantize(b.brushes),
  decals: b.decals,
  bakedLights: quantize(b.lights),
  dynamicLights: [
    { position: [0, -2.4, 0], color: LIGHT_RED, intensity: 18, range: 12, animation: 'pulse' },
    { position: [-44, 7, 26], color: LIGHT_ORANGE, intensity: 20, range: 14, animation: 'pulse' },
    { position: [44, 7, -26], color: LIGHT_COLD, intensity: 20, range: 14, animation: 'pulse' },
  ],
  effects: [
    { type: 'steam', position: [0, -4, 0], height: 3.2, radius: 1.4 },
    ...everywhere<MapDefinition['effects'][number]>((s) => [
      { type: 'fan', position: turned(s, [-6, 13, -27.75]), axis: 'z', radius: 1.9, speed: s * 1.5 },
      {
        type: 'shaft',
        from: turned(s, [-18, 17.2, -8]),
        to: turned(s, [-14, 0.2, -12]),
        radius: [1.3, 4.4],
        color: LIGHT_NEUTRAL,
      },
      { type: 'beacon', position: turned(s, [-7.4, 7, -6.8]) },
      { type: 'beacon', position: turned(s, [-32.4, 9.8, 14.6]) },
      {
        type: 'screen',
        position: turned(s, [-45.92, 6.4, 24]),
        yaw: turnedYaw(s, -90),
        width: 1.5,
        height: 1,
      },
      {
        type: 'screen',
        position: turned(s, [-45.92, 6.4, 22]),
        yaw: turnedYaw(s, -90),
        width: 1.5,
        height: 1,
      },
    ]),
  ],
  ambience: [
    { sound: 'furnace', position: [0, 3, 0], volume: 1 },
    ...everywhere<MapDefinition['ambience'][number]>((s) => [
      { sound: 'pump', position: turned(s, [-20, 2, 5.6]), volume: 0.6 },
      { sound: 'fan', position: turned(s, [-6, 13, -27.75]), volume: 0.7 },
      { sound: s === 1 ? 'furnace' : 'core', position: turned(s, [-45, 7, 26]), volume: 0.6 },
    ]),
  ],
  spawns: everywhere<SpawnPoint>((s) =>
    (
      [
        [[-44, 4.02, 13], -90],
        [[-44, 4.02, 26.4], -90],
        [[-34, 4.02, 12], -90],
        [[-34.5, 4.02, 21.6], -90],
        [[-36, 0.02, 5], -90],
        [[-44, 0.02, -6], -90],
        [[-26, 0.02, 11.6], -90],
        [[-26, 7.02, 26], -90],
      ] as const
    ).map(([position, yaw]) => ({ position: turned(s, position), yaw: turnedYaw(s, yaw) })),
  ),
  jumpPads: everywhere<JumpPad>((s) => [
    {
      id: s === 1 ? 'north-gallery-lift' : 'south-gallery-lift',
      position: turned(s, [-25, 0, -17]),
      radius: 1.1,
      target: turned(s, [-16, 7, -26]),
      apex: 2.5,
    },
    {
      id: s === 1 ? 'west-deck-lift' : 'east-deck-lift',
      position: turned(s, [-12, 0, -9]),
      radius: 1.1,
      target: turned(s, [-5, 7, -4]),
      apex: 2.4,
    },
  ]),
  teleporters: [],
  killVolumes: [],
  flags: [
    [-39, 4, 19],
    [39, 4, -19],
  ],
  items: [
    // In the exact middle, one above the other.
    { item: 'overcharge', position: [0, 7, 0] },
    { item: 'armorHeavy', position: [0, -4, 0] },
    ...everywhere<ItemSpawn>((s) =>
      (
        [
          ['demolisher', [-24, 0, -8]],
          ['breacher', [-30, 0, 5]],
          ['lancer', [2, 7, 26]],
          ['arc9', [-14.5, 0, -20]],
          ['foundry', [-36, 4, 25.6]],
          ['armorLight', [-43, 0, -25]],
          ['healthLarge', [15, 0, 21]],
          ['healthMedium', [-12.8, 0, 12]],
          ['healthMedium', [-38, 0, -14]],
          ['healthMedium', [-14, 7, 26]],
          ['armorShard', [0, 6.99, 10]],
          ['armorShard', [0, 6.99, 13]],
          ['armorShard', [0, 6.99, 16]],
          ['healthSmall', [-14, 0, 16]],
          ['healthSmall', [-14, 0, 18]],
          ['healthSmall', [-14, 0, 20]],
          ['riveterAmmo', [-41, 0, -1]],
          ['demolisherAmmo', [-6, 7, 5.4]],
          ['lancerAmmo', [-4, 0, 21]],
          ['breacherAmmo', [-4, 0, -10.6]],
          ['arc9Ammo', [-32, 0, -22]],
          ['foundryAmmo', [14, 7, 26]],
        ] as const
      ).map(([item, position]) => ({ item, position: turned(s, position) })),
    ),
  ],
  targets: everywhere<TrainingTarget>((s) => [
    { position: turned(s, [-30, 0, -8]), moveTo: turned(s, [-30, 0, 0]), period: 5, health: 100 },
    { position: turned(s, [-10, 0, 14]), moveTo: turned(s, [-2, 0, 14]), period: 5, health: 100 },
    { position: turned(s, [-6, 7, 26]), health: 100 },
    { position: turned(s, [-4, 7, 2.5]), health: 100 },
  ]),
  areas: [
    { name: 'FURNACE BASE', volume: { min: [-46, 3.5, 10], max: [-28, 18, 28] } },
    { name: 'COOLANT BASE', volume: { min: [28, 3.5, -28], max: [46, 18, -10] } },
    { name: 'THE TRENCH', volume: { min: [-17, -6, -3.5], max: [17, -0.5, 3.5] } },
    { name: 'THE CRUSHER', volume: { min: [-9, -0.5, -8], max: [9, 18, 8] } },
    { name: 'SOUTH GALLERY', volume: { min: [-28, 5.5, 23], max: [34, 18, 28] } },
    { name: 'NORTH GALLERY', volume: { min: [-34, 5.5, -28], max: [28, 18, -23] } },
    { name: 'WEST YARD', volume: { min: [-46, -1, -28], max: [-9, 18, 28] } },
    { name: 'EAST YARD', volume: { min: [9, -1, -28], max: [46, 18, 28] } },
    { name: 'ORE HALL', volume: { min: [-46, -1, -28], max: [46, 18, 28] } },
  ],
  reflections: [-16, 4, -12],
  rooms: [
    {
      id: 'crusher-63',
      volumes: [{ min: [-47, -6, -29], max: [47, 18.5, 29] }],
      reflections: [-16, 4, -12],
    },
  ],
  menuCamera: [
    { position: [-28, 9.5, -10], target: [0, 3, 0] },
    { position: [-14, 12, -16], target: [2, 3, 0] },
    { position: [6, 12.5, -17], target: [0, 4, 0] },
    { position: [22, 11, -4], target: [0, 3, 0] },
    { position: [28, 9.5, 10], target: [0, 3, 0] },
    { position: [14, 12, 16], target: [-2, 3, 0] },
    { position: [-6, 12.5, 17], target: [0, 4, 0] },
    { position: [-22, 11, 4], target: [0, 3, 0] },
  ],
}

/** The machine in the middle: a way through it, one below and one above. */
function crusher(): void {
  b.box('concrete', [-17, 17], [-9, -4], [-3.5, 3.5])
  b.box('concreteFloor', [-7, 7], [-0.6, 0], [-3.5, 3.5])
  b.box('concreteFloor', [-8, 8], [6.4, 7], [-7.5, 7.5])
  for (const [x, z] of [
    [-8.06, 0],
    [8.06, 0],
  ] as const)
    b.decor('hazard', [x - 0.08, x + 0.08], [6.3, 7.02], [z - 7.5, z + 7.5])
  for (const s of SIDES) {
    const z = (a: number, c: number) => range(s * a, s * c)
    b.box('paintedSteel', [-7, 7], [0, 6.4], z(1.7, 6))
    b.box('concreteDark', [-7.4, 7.4], [0, 0.9], z(6, 6.5))
    b.decor('hazard', [-8, 8], [6.3, 7.02], z(7.5, 7.62))
    for (const side of [-1, 1])
      for (const y of [1.9, 4.2]) b.decor('steel', range(side * 7, side * 7.1), [y, y + 0.3], z(1.7, 6))
    // Ribs and rollers with their teeth, on the outside.
    for (const x of [-6.6, -2.2, 2.2, 6.6]) b.decor('steel', [x - 0.25, x + 0.25], [0.9, 6.4], z(6, 6.4))
    for (const [x, y] of [
      [-4.4, 3.4],
      [0, 3.4],
      [4.4, 3.4],
    ] as const) {
      b.cylinder('steel', [x, y, s * 6], [x, y, s * 6.36], 1.6, 24, true)
      b.cylinder('rust', [x, y, s * 6.36], [x, y, s * 6.5], 1.25, 24, true)
      b.cylinder('steel', [x, y, s * 6.5], [x, y, s * 6.8], 0.4, 12, true)
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2
        const [cx, cy] = [x + Math.cos(angle) * 0.95, y + Math.sin(angle) * 0.95]
        b.cylinder('steel', [cx, cy, s * 6.5], [cx, cy, s * 6.58], 0.13, 6, true)
      }
    }
    // Inside the passage: jaws overhead and red light.
    for (let x = -6; x <= 6; x += 1.5) {
      b.cylinder('rust', [x, 5.4, s * 0.8], [x, 6.4, s * 0.8], 0.3, 6, true)
      b.cylinder('steel', [x, 4.9, s * 0.8], [x, 5.4, s * 0.8], 0.16, 6, true)
    }
    for (const x of [-4, 4]) b.lamp([x, 3.4, s * 1.7], [0, -s], LIGHT_RED, 12, 11, 'glowRed')
    b.lamp([s * -5, -2, s * -3.5], [0, s], LIGHT_RED, 12, 12, 'glowRed')
    b.lamp([s * 5, -2, s * -3.5], [0, s], LIGHT_NEUTRAL, 10, 11, 'glowWhite')
    b.box('steel', range(s * 4.6, s * 6.4), [7, 8.2], z(-1, 1))
    b.box('rust', range(s * 1.6, s * 3.4), [7, 8.2], z(-6.4, -4.9))
    b.pipe('steel', 0.4, [s * 5.5, 8.2, 0], [s * 5.5, 16.8, 0])
  }
}

/** For the west. */
function ground(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  for (const [along, across] of [
    [x(-46, 46), z(3.5, 28)],
    [x(-46, -17), z(-3.5, 3.5)],
  ] as const) {
    b.box('concreteDark', along, [-9, -0.6], across)
    b.box('concreteFloor', along, [-0.6, 0], across)
  }
  b.slope('ramp', 'concrete', x(-17, -9), [-4, 0], [-3.5, 3.5], facing(s, '-x'))
  b.decor('hazard', x(-17, -7), [0, 0.012], z(3.5, 3.85))
  b.decor('hazard', x(-17, -7), [0, 0.012], z(-3.85, -3.5))
  b.decor('hazard', x(-7.35, -7), [0, 0.013], [-1.7, 1.7])
}

/** Outer walls, roof and its light. For the west and the north. */
function walls(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.box('concrete', x(-48, -46), [-9, 20], [-30, 30])
  b.box('concrete', [-46, 46], [-9, 20], z(-30, -28))
  b.box('concreteDark', [-46, 46], [18, 20], z(-28, 0))
  for (const at of [-34, -20, -6, 8, 22, 36]) {
    b.box('concreteDark', [at - 0.6, at + 0.6], [16.4, 18], z(-28, 0))
    b.decor('concreteDark', x(at - 0.5, at + 0.5), [8, 16.4], z(-28, -27.1))
  }
  for (const at of [-18, 0, 18]) b.box('concreteDark', x(-46, -45), [9.4, 16.4], [at - 0.6, at + 0.6])
  b.fanHousing('z', s * -6, 13, s * -28, s, 1.9)
  b.decor('corrugated', x(-45.9, 19.8), [0, 3.2], z(-28, -27.95))
  b.decor(
    'corrugated',
    x(-46, -45.95),
    [0, 3.2],
    [-27.9, 9.9].map((v) => v * s).sort((a, c) => a - c) as [number, number],
  )
  b.pipe('rust', 0.3, [s * -45.4, 11.6, s * -27.4], [s * 45.4, 11.6, s * -27.4])
  b.pipe('steel', 0.42, [s * -45.3, 12.8, -27], [s * -45.3, 12.8, 27])
  for (const at of [-27, 0, 27]) b.tube('x', [s * at, 17.3, s * -14], 9, LIGHT_NEUTRAL, 250, 34, 'glowWhite')
  b.tube('x', [s * -14, 17.3, s * -2], 8, LIGHT_COLD, 150, 30, 'glowCold')
}

/** Belt that climbs to the top of the machine. For the west. */
function conveyor(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.slope('ramp', 'corrugated', x(-27, -8), [0, 7], z(4.2, 7.4), facing(s, '+x'))
  for (let i = 0; i < 9; i++) {
    const at = -25 + i * 2
    const height = ((at + 27) / 19) * 7
    for (const side of [4.14, 7.46])
      b.cylinder(
        'steel',
        [s * at, height - 0.35, s * (side - 0.08)],
        [s * at, height - 0.35, s * (side + 0.08)],
        0.26,
        12,
        true,
      )
  }
  b.lamp([s * -14, 1.6, s * 7.4], [0, s], LIGHT_ORANGE, 14, 12, 'glowOrange')
}

/** Home of a team, in its corner. For the west, in the south. */
function base(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  const isHot = s === 1
  const light = isHot ? LIGHT_ORANGE : LIGHT_COLD
  const glow = isHot ? 'glowOrange' : 'glowCold'
  b.box('concrete', x(-46, -28), [0, 3.4], z(10, 28))
  b.box('concreteFloor', x(-46, -28), [3.4, 4], z(10, 28))
  b.decor('hazard', x(-28.35, -28), [4, 4.012], z(10, 24))
  b.decor('hazard', x(-39, -28.35), [4, 4.012], z(10, 10.35))
  b.decor(glow, x(-28, -27.96), [2.6, 2.8], z(10.4, 13.6))
  b.decor(glow, x(-28, -27.96), [2.6, 2.8], z(19.4, 23.8))
  b.slope('ramp', 'concrete', x(-28, -20), [0, 4], z(14, 19), facing(s, '-x'))
  b.slope('stairs', 'concrete', x(-44, -39), [0, 4], z(2, 10), facing(s, '+z'), 16)

  // The flag, under a roof on four pillars.
  b.column(glow, [s * -39, s * 19], [4, 4.015], 1.1, 24, true)
  b.column('steel', [s * -39, s * 19], [4, 4.03], 0.8, 24, true)
  b.box('concreteDark', x(-46, -32), [9, 9.8], z(14, 28))
  b.decor('hazard', x(-32, -31.92), [9, 9.8], z(14, 28))
  b.decor('hazard', x(-46, -32), [9, 9.8], z(13.92, 14))
  for (const [px, pz] of [
    [-33, 15],
    [-33, 23],
    [-44.6, 15],
  ] as const) {
    b.box('concrete', x(px - 0.45, px + 0.45), [4, 9], z(pz - 0.45, pz + 0.45))
    b.decor(glow, x(px + 0.45, px + 0.48), [5.4, 7], z(pz - 0.08, pz + 0.08))
  }
  b.box('concrete', x(-31.4, -30.6), [4, 5.4], z(10.4, 13))
  b.container(x(-45.8, -43.6), [4, 6.6], z(16.4, 21))
  b.box('steel', x(-46, -45.2), [4, 4.9], z(21.4, 25))
  b.decor('paintedSteel', x(-46, -45.1), [4.9, 4.97], z(21.3, 25))
  for (const at of [22, 24]) b.decor('concreteDark', x(-46, -45.93), [5.8, 7], z(at - 0.85, at + 0.85))
  for (const at of [17, 24.6]) b.tube('x', [s * -39, 8.7, s * at], 7, light, 60, 17, glow)
  b.tube('x', [s * -38, 15.6, s * 12], 8, light, 110, 24, glow)
  b.lamp([s * -28, 1.8, s * 12], [s, 0], light, 16, 13, glow)
  b.lamp([s * -36, 2.6, s * 10], [0, -s], light, 16, 13, glow)
}

/** From the base to the yard in front of the other one, with a bridge to the machine. For the south. */
function gallery(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.slope('stairs', 'concrete', x(-34, -28), [4, 7], z(24, 28), facing(s, '+x'), 12)
  b.box('grate', x(-28, 20), [6.6, 7], z(24, 28))
  b.slope('stairs', 'concrete', x(20, 34), [0, 7], z(24, 28), facing(s, '-x'), 28)
  b.box('grate', [-1.6, 1.6], [6.6, 6.99], z(7.5, 24))
  b.decor('paintedSteel', x(-28, -1.6), [6.3, 7.03], z(23.88, 24))
  b.decor('paintedSteel', x(1.6, 20), [6.3, 7.03], z(23.88, 24))
  for (const at of [-1.72, 1.6]) b.decor('paintedSteel', [at, at + 0.12], [6.3, 7.03], z(7.6, 24))
  for (const at of [-20, -10, 6, 16]) {
    b.column('concrete', [s * at, s * 24.7], [0, 6.6], 0.45)
    b.column('hazard', [s * at, s * 24.7], [0.9, 1.4], 0.48, 8, true)
  }
  for (const at of [12, 19]) b.cylinder('steel', [0, 7, s * at], [0, 18, s * at], 0.05, 6, true)
  b.box('steel', [-0.25, 0.25], [0, 6.6], z(15.6, 16.1))
  for (const at of [-15, 0, 12]) b.tube('x', [s * at, 6.3, s * 26], 5, LIGHT_NEUTRAL, 40, 16, 'glowWhite')
  b.box('rust', x(8, 9.6), [7, 8.2], z(26.6, 28))
  b.box('rust', x(-20, -18.4), [7, 8.2], z(26.6, 28))
}

/** What stands on the ground. For the west and the north. */
function yard(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.wall('concrete', 'z', x(-21, -20), z(-21, -6), [0, 5], [{ along: z(-15.5, -11.5), y: [0, 3.6] }])
  b.container(x(-40, -34), [0, 2.6], z(-20, -17.6))
  b.container(x(-36, -30), [0, 2.6], z(-12.4, -10))
  b.box('concreteDark', x(-34, -32.4), [0, 1.3], z(-3, 0))
  b.box('concreteDark', x(-10.4, -8.6), [0, 1.3], z(-15.4, -13.6))
  b.container(x(-11, -5), [0, 2.6], z(17, 19.4))
  b.box('rust', x(-18.4, -16.6), [0, 1.3], z(9.4, 11.2))
  // Heaps of ore under their hoppers.
  for (const [px, pz] of [
    [-44, -12],
    [-3, -19],
  ] as const) {
    b.column('rust', [s * px, s * pz], [0, 0.7], 1.7, 10)
    b.column('rust', [s * px, s * pz], [0.7, 1.4], 1.1, 9)
    b.column('steel', [s * px, s * pz], [11, 13], 1.5, 12, true)
    b.column('steel', [s * px, s * pz], [10, 11], 0.7, 12, true)
    b.column('steel', [s * px, s * pz], [13, 18], 0.3, 8, true)
  }
  b.cabinet('x', s * -46, s, s * -4, 0)
  b.lamp([s * -20, 4.2, s * -9], [s, 0], LIGHT_NEUTRAL, 16, 13, 'glowWhite')
  b.lamp([s * -21, 4.2, s * -18], [-s, 0], LIGHT_ORANGE, 16, 13, 'glowOrange')
  b.lamp([s * -46, 5, s * -20], [s, 0], LIGHT_ORANGE, 24, 15, 'glowOrange')
  b.lamp([s * -46, 5, s * 5], [s, 0], LIGHT_NEUTRAL, 20, 14, 'glowWhite')
}

function typography(): void {
  for (const s of SIDES) {
    const inward = s === 1 ? SOUTH : NORTH
    const outward = s === 1 ? NORTH : SOUTH
    const [out, back] = s === 1 ? [EAST, WEST] : [WEST, EAST]
    const team = s === 1 ? PAINT_ORANGE : PAINT_COLD
    const name = s === 1 ? 'FURNACE' : 'COOLANT'
    b.text('CRUSHER', [s * 15, 13.6, s * -27.98], inward, 12, 2.4, PAINT_WHITE)
    b.text('63', [s * -13, 14, s * -27.98], inward, 4.6, 3.2, PAINT_RED)
    b.text(name, [s * -45.98, 14.8, s * 9], out, 12, 2.4, team)
    b.text('BASE', [s * -27.94, 1.4, s * 21.6], out, 2.6, 0.8, team)
    b.text(name, [s * -33, 1.6, s * 9.98], outward, 5, 1, team)
    b.text('YARD', [s * -19.98, 4.3, s * -18.4], out, 2.2, 0.6, PAINT_WHITE)
    b.text('KEEP OUT', [s * -7.02, 5.2, s * -3.9], back, 3.6, 0.8, PAINT_RED)
    b.text('ORE', [s * -31, 0.02, s * -16], SKY, 4, 2, PAINT_YELLOW, inward)
  }
}
