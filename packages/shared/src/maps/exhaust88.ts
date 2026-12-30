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
import type { ItemSpawn, MapDefinition, SpawnPoint, TrainingTarget } from './types.ts'

/*
 * EXHAUST 88 — platforms hung in a giant ventilation shaft, above its turbine. For everyone for themselves.
 * Layout and intentions: docs/MAP_DESIGN.md.
 *
 * -Z is north. Floors: LOWER RING y=-6, HUB and side docks y=0, control posts y=3, upper docks y=6, their roofs y=9,
 * CROWN y=12. The same after half a turn, except the two strongest items. Run `pnpm bake` after any change.
 */

const b = new MapBuilder()

shaft()
hub()
for (const side of SIDES) {
  dock(side)
  post(side)
  corners(side)
}
typography()

export const EXHAUST_88: MapDefinition = {
  id: 'exhaust-88',
  name: 'EXHAUST 88',
  bounds: { min: [-32, -22, -32], max: [32, 24, 32] },
  brushes: quantize(b.brushes),
  decals: b.decals,
  bakedLights: quantize(b.lights),
  dynamicLights: [
    { position: [0, -15, 12], color: LIGHT_ORANGE, intensity: 60, range: 26, animation: 'pulse' },
    { position: [0, -15, -12], color: LIGHT_ORANGE, intensity: 60, range: 26, animation: 'pulse' },
  ],
  effects: [
    { type: 'fan', position: [0, -19.4, 0], axis: 'y', radius: 15, speed: 1.1 },
    { type: 'fan', position: [0, 23.2, 0], axis: 'y', radius: 9, speed: -0.7 },
    ...everywhere<MapDefinition['effects'][number]>((s) => [
      { type: 'steam', position: turned(s, [-13, -14, -13]), height: 15, radius: 2.4 },
      { type: 'steam', position: turned(s, [14, -14, -10]), height: 12, radius: 2 },
      {
        type: 'shaft',
        from: turned(s, [-7, 22.6, -4]),
        to: turned(s, [-10, -8, -7]),
        radius: [1.6, 5],
        color: LIGHT_COLD,
      },
      { type: 'beacon', position: turned(s, [-9.6, 9, -25.4]) },
      { type: 'beacon', position: turned(s, [-19.4, 6, 8.6]) },
      {
        type: 'screen',
        position: turned(s, [-3.4, 5.4, -31.92]),
        yaw: turnedYaw(s, 180),
        width: 1.5,
        height: 1,
      },
      {
        type: 'screen',
        position: turned(s, [-1.4, 5.4, -31.92]),
        yaw: turnedYaw(s, 180),
        width: 1.5,
        height: 1,
      },
    ]),
  ],
  ambience: [
    { sound: 'fan', position: [0, -12, 0], volume: 1 },
    { sound: 'core', position: [0, 0, 0], volume: 0.5 },
    ...everywhere<MapDefinition['ambience'][number]>((s) => [
      { sound: 'buzz', position: turned(s, [-26, 4.6, 0]), volume: 0.5 },
      { sound: 'steam', position: turned(s, [-13, -6, -13]), volume: 0.5 },
    ]),
  ],
  spawns: everywhere<SpawnPoint>((s) =>
    (
      [
        [[-27, 0.02, -7], 180],
        [[-18, 0.02, 9], 0],
        [[-28, 3.02, -25], 180],
        [[-28, 0.02, 25], 0],
        [[-24, 6.02, 5], 0],
        [[-8, 3.02, -30], 180],
        [[5, 9.02, -28], 90],
      ] as const
    ).map(([position, yaw]) => ({ position: turned(s, position), yaw: turnedYaw(s, yaw) })),
  ),
  jumpPads: SIDES.flatMap((s) => {
    const [name, other] = s === 1 ? ['north', 'west'] : ['south', 'east']
    return [
      {
        id: `${name}-roof-lift`,
        position: turned(s, [-7, 3, -20]),
        radius: 1,
        target: turned(s, [-4.5, 9, -28]),
        apex: 2.5,
      },
      {
        id: `${name}-crown-lift`,
        position: turned(s, [0, 9, -26.6]),
        radius: 1,
        target: turned(s, [0, 12, -3.5]),
        apex: 4,
      },
      {
        id: `${other}-gap-lift`,
        position: turned(s, [-26, 0, 28]),
        radius: 1.1,
        target: turned(s, [-12, 3, 30]),
        apex: 3,
      },
      {
        id: `${name}-ring-lift`,
        position: turned(s, [-7.7, -6, -7.7]),
        radius: 1,
        target: turned(s, [-4.6, 0, -4.6]),
        apex: 3,
      },
    ]
  }),
  teleporters: [],
  killVolumes: [{ min: [-32, -30, -32], max: [32, -11, 32] }],
  items: [
    // Eighteen meters apart: the way from one to the other is a fall.
    { item: 'overcharge', position: [3.4, 12, 0] },
    { item: 'armorHeavy', position: [-5, -6, 0] },
    ...everywhere<ItemSpawn>((s) =>
      (
        [
          ['demolisher', [-20, 0, 0]],
          ['breacher', [-26, 0, 0]],
          ['lancer', [-7.5, 9, -30]],
          ['arc9', [-27.5, 3, -29.5]],
          ['foundry', [-29.5, 0, 29.5]],
          ['armorLight', [-24, 6, -7]],
          ['healthLarge', [0, -6, -10]],
          ['healthMedium', [4, 3, -29]],
          ['healthMedium', [-5.4, 0, 3.4]],
          ['healthMedium', [-30, 0, 15]],
          ['armorShard', [-9, 5.99, 0]],
          ['armorShard', [-12, 5.99, 0]],
          ['armorShard', [-15, 5.99, 0]],
          ['healthSmall', [-20, 3, -30]],
          ['healthSmall', [-17, 3, -30]],
          ['healthSmall', [-14, 3, -30]],
          ['riveterAmmo', [-18, 0, -8]],
          ['demolisherAmmo', [0, 3, -23]],
          ['lancerAmmo', [-21, 6, 7]],
          ['breacherAmmo', [-12, 3, 30]],
          ['arc9Ammo', [3.4, 0, 5.4]],
          ['foundryAmmo', [8, 9, -30]],
        ] as const
      ).map(([item, position]) => ({ item, position: turned(s, position) })),
    ),
  ],
  targets: everywhere<TrainingTarget>((s) => [
    { position: turned(s, [-18, 0, -5]), moveTo: turned(s, [-18, 0, 5]), period: 5, health: 100 },
    { position: turned(s, [-5, 3, -27]), moveTo: turned(s, [2, 3, -27]), period: 5, health: 100 },
    { position: turned(s, [-22, 6, 2]), health: 100 },
    { position: turned(s, [2.4, 0, -6]), health: 100 },
  ]),
  areas: [
    { name: 'CROWN', volume: { min: [-6, 11, -6], max: [6, 24, 6] } },
    { name: 'LOWER RING', volume: { min: [-13, -11, -13], max: [13, -1, 13] } },
    { name: 'WEST DOCK', volume: { min: [-32, -2, -12], max: [-16, 24, 12] } },
    { name: 'EAST DOCK', volume: { min: [16, -2, -12], max: [32, 24, 12] } },
    { name: 'NORTH POST', volume: { min: [-10, 1, -32], max: [10, 24, -15] } },
    { name: 'SOUTH POST', volume: { min: [-10, 1, 15], max: [10, 24, 32] } },
    { name: 'HUB', volume: { min: [-16, -1, -15], max: [16, 11, 15] } },
    { name: 'CATWALKS', volume: { min: [-32, -2, -32], max: [32, 24, 32] } },
  ],
  reflections: [-11, 3, -7],
  rooms: [
    { id: 'exhaust-88', volumes: [{ min: [-33, -23, -33], max: [33, 25, 33] }], reflections: [-11, 3, -7] },
  ],
  menuCamera: [
    { position: [-15, 8.5, -13], target: [0, 2, 0] },
    { position: [0, 11, -17], target: [0, 5, 0] },
    { position: [15, 14, -13], target: [0, 3, 0] },
    { position: [19, 17, 0], target: [0, 4, 0] },
    { position: [15, 14, 13], target: [-2, 1, 0] },
    { position: [0, 11, 17], target: [0, 5, 0] },
    { position: [-15, 8.5, 13], target: [0, 1, 0] },
    { position: [-18, 9, 0], target: [0, 6, 0] },
  ],
}

/** Walls, turbine and roof. Nothing here is within reach. */
function shaft(): void {
  for (const s of SIDES) {
    b.box('concrete', range(s * 32, s * 34), [-24, 26], [-34, 34])
    b.box('concrete', [-32, 32], [-24, 26], range(s * 32, s * 34))
    // Ribs, all the way down.
    for (const at of [-21, -14, 14, 21])
      b.decor('concreteDark', [at - 0.7, at + 0.7], [-22, 24], range(s * 32, s * 31.2))
    for (const at of [-21, -14, 14, 21])
      b.decor('concreteDark', range(s * 32, s * 31.2), [-22, 24], [at - 0.7, at + 0.7])
    for (const y of [-9, 14]) {
      b.decor('steel', range(s * 32, s * 31.5), [y, y + 0.7], [-32, 32])
      b.decor('steel', [-32, 32], [y, y + 0.7], range(s * 32, s * 31.5))
    }
    // Windows of the building around it.
    for (const at of [-26, -17.5, -7, 7, 17.5, 26])
      for (const [y, isLit] of [
        [17.5, at < 0],
        [20.5, at > 7],
      ] as const) {
        const glass = isLit ? 'glowWhite' : 'concreteDark'
        b.decor('steel', [at - 1.7, at + 1.7], [y - 0.15, y + 1.35], range(s * 32, s * 31.9))
        b.decor(glass, [at - 1.5, at + 1.5], [y, y + 1.2], range(s * 31.9, s * 31.86))
        b.decor('steel', range(s * 32, s * 31.9), [y - 0.15, y + 1.35], [at - 1.7, at + 1.7])
        b.decor(glass, range(s * 31.9, s * 31.86), [y, y + 1.2], [at - 1.5, at + 1.5])
        if (!isLit) continue
        b.lights.push({ position: [at, y + 0.4, s * 30.8], color: LIGHT_NEUTRAL, intensity: 9, range: 11 })
        b.lights.push({ position: [s * 30.8, y + 0.4, at], color: LIGHT_NEUTRAL, intensity: 9, range: 11 })
      }
    for (const at of [-10.5, 10.5]) {
      b.tube('x', [at, 22.9, s * 16], 9, LIGHT_COLD, 330, 42, 'glowCold')
      b.tube('z', [s * 22, 22.9, at], 9, LIGHT_NEUTRAL, 330, 42, 'glowWhite')
    }
    b.pipe('rust', 0.5, [s * 30.6, -21, s * -24], [s * 30.6, 23, s * -24])
    b.pipe('steel', 0.34, [s * 24, -21, s * 31], [s * 24, 23, s * 31])
  }
  b.box('concreteDark', [-32, 32], [24, 26], [-32, 32])
  b.ring('steel', [0, 0], 9, 9.8, [22.8, 24], 32, true)
  b.box('concreteDark', [-32, 32], [-24, -22], [-32, 32])
  b.ring('steel', [0, 0], 15.2, 16.2, [-21, -18.6], 32, true)
  b.ring('glowOrange', [0, 0], 16.2, 16.6, [-21.6, -21.2], 32, true)
  for (let i = 0; i < 8; i++) {
    const angle = ((i + 0.5) / 8) * Math.PI * 2
    b.lights.push({
      position: [Math.cos(angle) * 18, -19, Math.sin(angle) * 18],
      color: LIGHT_ORANGE,
      intensity: 70,
      range: 22,
    })
  }
}

/** What hangs around the central duct. */
function hub(): void {
  b.column('concrete', [0, 0], [-22, 24], 2.4, 16)
  for (const y of [-14, 8.4, 16]) b.column('rust', [0, 0], [y, y + 0.8], 2.55, 16, true)
  b.column('hazard', [0, 0], [1, 1.5], 2.46, 16, true)
  b.ring('concreteFloor', [0, 0], 2.2, 8.5, [-0.6, 0], 16)
  b.ring('hazard', [0, 0], 8.1, 8.45, [0, 0.012], 16, true)
  b.ring('steel', [0, 0], 8.44, 8.7, [-0.8, -0.05], 16, true)
  b.ring('grate', [0, 0], 2.2, 12, [-6.4, -6], 16)
  b.ring('paintedSteel', [0, 0], 11.94, 12.1, [-6.6, -5.97], 16, true)
  b.ring('grate', [0, 0], 2.2, 5.2, [5.6, 6], 16)
  b.ring('paintedSteel', [0, 0], 5.14, 5.3, [5.4, 6.03], 16, true)
  b.ring('steel', [0, 0], 2.2, 4.5, [11.6, 12], 16)
  b.ring('hazard', [0, 0], 4.44, 4.6, [11.5, 12.02], 16, true)
  for (let i = 0; i < 8; i++) {
    const [x, z] = [Math.cos(((i + 0.5) / 4) * Math.PI), Math.sin(((i + 0.5) / 4) * Math.PI)]
    // Brackets below the ring of the hub, then the chains of the lower ring.
    b.cylinder('steel', [x * 2.4, -3.6, z * 2.4], [x * 7.6, -0.7, z * 7.6], 0.16, 8, true)
    b.cylinder('steel', [x * 11.4, -6, z * 11.4], [x * 8.4, -0.6, z * 8.4], 0.05, 6, true)
    b.cylinder('steel', [x * 2.4, 9.4, z * 2.4], [x * 4.2, 11.6, z * 4.2], 0.1, 6, true)
  }
  for (const s of SIDES) {
    // Low blocks to hide behind.
    b.box('concreteDark', range(s * 5.4, s * 6.8), [0, 1.3], range(s * -6.2, s * -4.8))
    for (const [x, z] of [
      [2.42, 0],
      [0, 2.42],
    ] as const) {
      const normal = [Math.sign(x) * s + 0, Math.sign(z) * s + 0] as const
      b.lamp([x * s, 4.2, z * s], normal, LIGHT_NEUTRAL, 26, 15, 'glowWhite')
      b.lamp([x * s, -2.4, z * s], normal, LIGHT_RED, 22, 15, 'glowRed')
      b.lamp([x * s, 14.2, z * s], normal, LIGHT_RED, 16, 14, 'glowRed')
    }
  }
}

/** Landing against a side wall, with a room under its upper floor. For the west. */
function dock(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.box('concreteFloor', x(-32, -16), [-0.6, 0], [-12, 12])
  b.box('concreteDark', x(-32, -22), [-3.4, -0.6], [-9, 9])
  b.decor('hazard', x(-16.35, -16), [0, 0.012], [-12, 12])
  b.decor('steel', x(-16, -15.8), [-0.8, -0.03], [-12, 12])
  b.box('grate', x(-16, -8.2), [-0.4, -0.01], [-1.6, 1.6])
  for (const at of [-1.72, 1.6]) b.decor('paintedSteel', x(-15.8, -8.4), [-0.6, 0.02], [at, at + 0.12])
  for (const at of [-11, -5, 5, 11])
    b.cylinder('steel', [s * -31.8, -7, at], [s * -17, -0.6, at], 0.24, 8, true)

  b.wall(
    'concrete',
    'z',
    x(-23.4, -22.6),
    [-9, 9],
    [0, 5.6],
    [
      { along: [-1.8, 1.8], y: [0, 3.6] },
      { along: z(4.6, 8), y: [0, 3.6] },
    ],
  )
  b.box('grate', x(-28.5, -19), [5.6, 6], [-9, 9])
  b.box('grate', x(-32, -28.5), [5.6, 6], z(-9, -3))
  b.slope('stairs', 'concrete', x(-32, -28.5), [0, 6], z(-3, 9), facing(s, '-z'), 24)
  b.decor('paintedSteel', x(-19.12, -19), [5.3, 6.03], [-9, 9])
  for (const at of [-9.12, 9]) b.decor('paintedSteel', x(-28.5, -19), [5.3, 6.03], [at, at + 0.12])
  for (const at of [-8.4, 8.4]) b.box('steel', x(-19.6, -19.2), [0, 5.6], [at - 0.2, at + 0.2])
  b.box('grate', x(-19, -4.9), [5.6, 5.99], [-1.3, 1.3])
  for (const at of [-1.42, 1.3]) b.decor('paintedSteel', x(-19, -5.3), [5.4, 6.02], [at, at + 0.12])
  for (const at of [-9, -15])
    for (const side of [-1.36, 1.36])
      b.cylinder('steel', [s * at, 6, side], [s * at, 24, side], 0.05, 6, true)

  b.container(x(-21.8, -19.4), [0, 2.6], z(-8.4, -3.6))
  b.box('rust', x(-26, -24.4), [6, 7.3], z(-3.6, -2))
  b.cabinet('x', s * -32, s, s * -6, 0)
  b.tube('z', [s * -26, 5.2, 0], 6, LIGHT_NEUTRAL, 34, 15, 'glowWhite')
  b.lamp([s * -22.6, 4.6, s * 3.2], [s, 0], LIGHT_ORANGE, 18, 13, 'glowOrange')
  b.lamp([s * -32, 9.4, 0], [s, 0], LIGHT_ORANGE, 34, 18, 'glowOrange')
  b.lamp([s * -32, 9.4, s * 7], [s, 0], LIGHT_ORANGE, 34, 18, 'glowOrange')
}

/** Control post, on three floors. For the north. */
function post(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.slope('ramp', 'steel', [-1.6, 1.6], [0, 3], z(-15, -8.2), facing(s, '-z'))
  b.box('concreteFloor', [-10, 10], [2.4, 3], z(-32, -15))
  b.box('concreteDark', [-7, 7], [-0.6, 2.4], z(-32, -22))
  b.decor('steel', [-10, 10], [2.2, 2.97], z(-15, -14.85))
  b.decor('hazard', [-10, 10], [3, 3.012], z(-15.35, -15))
  b.box('grate', [-10, 10], [8.6, 9], z(-32, -25))
  b.decor('paintedSteel', x(-10, 6.6), [8.3, 9.03], z(-25, -24.88))
  b.slope('stairs', 'concrete', x(6.6, 10), [3, 9], z(-25, -17), facing(s, '-z'), 24)
  for (const at of [-9.6, 0, 5.8]) b.box('steel', x(at - 0.2, at + 0.2), [3, 8.6], z(-25.6, -25.2))
  b.wall(
    'concrete',
    'x',
    z(-26.4, -25.6),
    x(-9.4, 5.6),
    [3, 8.6],
    [
      { along: x(-8, -5), y: [3, 6.4] },
      { along: x(-2.6, 2), y: [3, 6.4] },
    ],
  )
  b.box('concreteDark', x(2.6, 5), [3, 4.3], z(-20.4, -19))
  b.box('steel', x(-4.6, -0.2), [3, 3.9], z(-32, -31.2))
  b.decor('paintedSteel', x(-4.6, -0.2), [3.9, 3.97], z(-32, -31.1))
  for (const at of [-3.4, -1.4]) b.decor('concreteDark', x(at - 0.85, at + 0.85), [4.8, 6], z(-32, -31.93))
  b.box('rust', x(2.4, 4), [9, 10.3], z(-31.6, -30))
  b.tube('x', [s * -2, 8.2, s * -29], 6, LIGHT_COLD, 34, 15, 'glowCold')
  for (const at of [-7, 0, 7]) b.lamp([s * at, 12.4, s * -32], [0, s], LIGHT_COLD, 30, 17, 'glowCold')
  b.lamp([s * -9, 7.4, s * -25.6], [0, s], LIGHT_NEUTRAL, 16, 13, 'glowWhite')
  b.lamp([s * 3.8, 7.4, s * -25.6], [0, s], LIGHT_NEUTRAL, 16, 13, 'glowWhite')
}

/** Ways along the walls. For the west: whole toward the north, broken toward the south. */
function corners(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.slope('ramp', 'concrete', x(-32, -28), [0, 3], z(-20, -12), facing(s, '-z'))
  b.box('concreteFloor', x(-32, -24), [2.4, 3], z(-32, -20))
  b.box('grate', x(-24, -10), [2.6, 3], z(-32, -28))
  b.decor('paintedSteel', x(-24, -10), [2.4, 3.03], z(-28, -27.88))
  b.decor('hazard', x(-24.35, -24), [3, 3.012], z(-28, -20))
  b.container(x(-31.8, -29.4), [3, 5.6], z(-27, -22.4))

  b.box('grate', x(-32, -28), [-0.4, 0], z(12, 20))
  b.decor('paintedSteel', x(-28, -27.88), [-0.6, 0.03], z(12, 20))
  b.box('concreteFloor', x(-32, -24), [-0.6, 0], z(20, 32))
  b.decor('hazard', x(-24.35, -24), [0, 0.012], z(20, 32))
  b.box('grate', x(-18.5, -10), [2.6, 3], z(28, 32))
  b.decor('paintedSteel', x(-18.5, -10), [2.4, 3.03], z(27.88, 28))
  // Torn end of the walkway.
  for (const [at, reach] of [
    [28.6, 0.9],
    [30, 1.5],
    [31.3, 0.6],
  ] as const)
    b.decor('rust', x(-18.5 - reach, -18.5), [2.68, 2.8], z(at - 0.12, at + 0.12))
  b.box('concreteDark', x(-31.6, -30), [0, 1.3], z(21, 23.4))
  for (const [at, y] of [
    [-28, 7],
    [-16, 7],
  ] as const) {
    b.lamp([s * at, y, s * -32], [0, s], LIGHT_COLD, 24, 15, 'glowCold')
    b.lamp([s * at, y, s * 32], [0, -s], LIGHT_RED, 24, 15, 'glowRed')
  }
  b.lamp([s * -32, 5, s * 16], [s, 0], LIGHT_RED, 22, 14, 'glowRed')
  b.lamp([s * -32, 7, s * -16], [s, 0], LIGHT_NEUTRAL, 22, 14, 'glowWhite')
}

function typography(): void {
  for (const s of SIDES) {
    const inward = s === 1 ? SOUTH : NORTH
    const out = s === 1 ? EAST : WEST
    b.text('EXHAUST', [0, 15.9, s * -31.98], inward, 12, 1.7, PAINT_WHITE)
    b.text('88', [s * -31.98, 11.6, 0], out, 7, 4.4, PAINT_ORANGE)
    b.text(s === 1 ? 'WEST DOCK' : 'EAST DOCK', [s * -22.58, 4.7, s * -4.6], out, 4.4, 0.8, PAINT_WHITE)
    b.text(s === 1 ? 'POST N' : 'POST S', [s * -3.8, 7.5, s * -25.58], inward, 3.2, 0.8, PAINT_COLD)
    b.text('NO STEP', [s * -25.4, 0.02, s * 24], SKY, 3.6, 0.8, PAINT_YELLOW, s === 1 ? EAST : WEST)
    b.text('DEPTH 400 M', [s * -31.98, -4.8, 0], out, 11, 1.8, PAINT_RED)
    b.text('H-1', [s * 4.4, 0.02, s * -4.4], SKY, 2.2, 1.1, PAINT_WHITE, inward)
  }
}
