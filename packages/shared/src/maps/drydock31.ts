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
import type { ItemSpawn, JumpPad, MapDefinition, SpawnPoint, Teleporter, TrainingTarget } from './types.ts'

/*
 * DRYDOCK 31 — underground dock where a submarine is being cut in two. Large, for teams.
 * Layout and intentions: docs/MAP_DESIGN.md.
 *
 * -Z is north. Floors: dock y=-6, quays y=0, walkways y=6. The gameplay is the same after half a turn:
 * everything is described for the west and north, then turned. Run `pnpm bake` after any change.
 */

const HULL_HEIGHT = -2.2
const HULL_RADIUS = 3.6

const b = new MapBuilder()

b.box('concreteDark', [-30, 30], [-10, -6], [-9, 9])
b.box('concreteDark', [-32, 32], [18, 20], [-26, 26])
for (const side of SIDES) {
  quay(side)
  dock(side)
  hull(side)
  yard(side)
}
crane()
typography()

export const DRYDOCK_31: MapDefinition = {
  id: 'drydock-31',
  name: 'DRYDOCK 31',
  bounds: { min: [-46, -8, -26], max: [46, 18, 26] },
  brushes: quantize(b.brushes),
  decals: b.decals,
  bakedLights: quantize(b.lights),
  dynamicLights: [
    { position: [0, -1.6, 3.2], color: LIGHT_ORANGE, intensity: 24, range: 14, animation: 'flicker' },
    { position: [0, -1.6, -3.2], color: LIGHT_ORANGE, intensity: 24, range: 14, animation: 'flicker' },
    { position: [-42.6, 2.4, 0], color: LIGHT_ORANGE, intensity: 22, range: 14, animation: 'pulse' },
  ],
  effects: [
    { type: 'steam', position: [0, -6, 0], height: 7, radius: 1.6 },
    { type: 'steam', position: [-18, 0.6, 0], height: 4, radius: 0.8 },
    { type: 'steam', position: [44.2, 4.6, 4], height: 4, radius: 0.8 },
    { type: 'fan', position: [-45.75, 9, 0], axis: 'x', radius: 1.7, speed: 1.6 },
    { type: 'fan', position: [45.75, 9, 0], axis: 'x', radius: 1.7, speed: -2 },
    { type: 'shaft', from: [-15, 17.2, 0], to: [-11, 1.7, 2.5], radius: [1.4, 4], color: LIGHT_COLD },
    { type: 'shaft', from: [15, 17.2, 0], to: [11, 1.7, -2.5], radius: [1.4, 4], color: LIGHT_COLD },
    ...everywhere<MapDefinition['effects'][number]>((s) => [
      { type: 'beacon', position: turned(s, [-2.6, 13.6, -24]) },
      { type: 'beacon', position: turned(s, [-30.4, 9.9, 0]) },
      {
        type: 'screen',
        position: turned(s, [-34.6, 8, -25.92]),
        yaw: turnedYaw(s, 180),
        width: 1.5,
        height: 1,
      },
      {
        type: 'screen',
        position: turned(s, [-36.5, 8, -25.92]),
        yaw: turnedYaw(s, 180),
        width: 1.5,
        height: 1,
      },
    ]),
  ],
  ambience: [
    { sound: 'furnace', position: [-45, 2, 0], volume: 1 },
    { sound: 'pump', position: [44.3, 2, 0], volume: 0.9 },
    { sound: 'furnace', position: [0, -2, 0], volume: 0.7 },
    { sound: 'steam', position: [-18, 1.4, 0], volume: 0.5 },
    { sound: 'steam', position: [44.2, 5, 4], volume: 0.5 },
    { sound: 'fan', position: [-45.75, 9, 0], volume: 0.7 },
    { sound: 'fan', position: [45.75, 9, 0], volume: 0.7 },
    { sound: 'buzz', position: [0, 13, 0], volume: 0.7 },
    { sound: 'portal', position: [-41, 1.8, -25], volume: 0.8 },
    { sound: 'portal', position: [41, 1.8, 25], volume: 0.8 },
  ],
  spawns: everywhere<SpawnPoint>((s) =>
    (
      [
        [[-36, 0.02, -16], 180],
        [[-36, 0.02, 16], 0],
        [[-44, 6.02, -20], -90],
        [[-37, 6.02, 20], 0],
        [[-20, 0.02, -23.5], -90],
        [[12, 0.02, -11], 90],
        [[-27, -5.98, 0], -90],
        [[10, 6.02, -24.5], 90],
      ] as const
    ).map(([position, yaw]) => ({ position: turned(s, position), yaw: turnedYaw(s, yaw) })),
  ),
  jumpPads: everywhere<JumpPad>((s) => [
    {
      id: s === 1 ? 'north-lift' : 'south-lift',
      position: turned(s, [-25, -6, -5]),
      radius: 1.1,
      target: turned(s, [-25, 6, -23]),
      apex: 2.5,
    },
  ]),
  teleporters: everywhere<Teleporter>((s) => [
    {
      id: s === 1 ? 'furnace-gate' : 'coolant-gate',
      trigger: {
        min: s === 1 ? [-42.6, 0, -25.2] : [39.4, 0, 24.8],
        max: s === 1 ? [-39.4, 3.4, -24.8] : [42.6, 3.4, 25.2],
      },
      destination: { position: turned(s, [25, 0.02, -12.8]), yaw: turnedYaw(s, 90) },
    },
  ]),
  killVolumes: [],
  items: [
    // One of each, in the middle: above the cut and at the bottom of it.
    { item: 'overcharge', position: [0, 6, 0] },
    { item: 'armorHeavy', position: [0, -6, 0] },
    ...everywhere<ItemSpawn>((s) =>
      (
        [
          ['demolisher', [-35, 0, 0]],
          ['breacher', [-9, -6, -5.6]],
          ['arc9', [-17, 0, -16.5]],
          ['lancer', [-26, 6, 23.5]],
          ['foundry', [-14.6, 1.6, 0]],
          ['armorLight', [-44, 6, -4]],
          ['healthLarge', [-44, 0, 14]],
          ['healthMedium', [-27, 0, -11]],
          ['healthMedium', [-20, 6, -23.5]],
          ['healthMedium', [-5, 0, -22.5]],
          ['armorShard', [0, 6, -16]],
          ['armorShard', [0, 6, -13]],
          ['armorShard', [0, 6, -10]],
          ['healthSmall', [-38, 6, 0]],
          ['healthSmall', [-36, 6, 0]],
          ['healthSmall', [-34, 6, 0]],
          ['riveterAmmo', [-44, 0, -10]],
          ['demolisherAmmo', [-36, 6, -16]],
          ['lancerAmmo', [-44, 6, 18]],
          ['breacherAmmo', [-24, 0, -24]],
          ['arc9Ammo', [-23.5, -6, 0]],
          ['foundryAmmo', [-36, 0, 18]],
        ] as const
      ).map(([item, position]) => ({ item, position: turned(s, position) })),
    ),
  ],
  targets: everywhere<TrainingTarget>((s) => [
    { position: turned(s, [-13, 6, -23.5]), moveTo: turned(s, [-4, 6, -23.5]), period: 5, health: 100 },
    { position: turned(s, [-12, 0, -17]), moveTo: turned(s, [-3.5, 0, -17]), period: 5, health: 100 },
    { position: turned(s, [-6, 1.6, 0]), health: 100 },
    { position: turned(s, [-35, 0, 9]), moveTo: turned(s, [-35, 0, 3]), period: 4, health: 100 },
  ]),
  areas: [
    { name: 'FURNACE YARD', volume: { min: [-46, -8, -26], max: [-31, 18, 26] } },
    { name: 'COOLANT YARD', volume: { min: [31, -8, -26], max: [46, 18, 26] } },
    { name: 'THE DOCK', volume: { min: [-31, -8, -9], max: [31, -0.4, 9] } },
    { name: 'THE HULL', volume: { min: [-21, -0.4, -2.8], max: [21, 5.6, 2.8] } },
    { name: 'CRANE BRIDGE', volume: { min: [-3, 5.6, -21], max: [3, 18, 21] } },
    { name: 'NORTH QUAY', volume: { min: [-31, -8, -26], max: [31, 18, 0] } },
    { name: 'SOUTH QUAY', volume: { min: [-31, -8, 0], max: [31, 18, 26] } },
  ],
  reflections: [-13, 4, 9],
  rooms: [
    {
      id: 'drydock-31-hall',
      volumes: [{ min: [-31, -7, -27], max: [31, 18.5, 27] }],
      reflections: [-13, 4, 9],
    },
    {
      id: 'drydock-31-west',
      volumes: [{ min: [-47, -7, -27], max: [-31, 12.5, 27] }],
      reflections: [-36, 4, 15],
    },
    {
      id: 'drydock-31-east',
      volumes: [{ min: [31, -7, -27], max: [47, 12.5, 27] }],
      reflections: [36, 4, -15],
    },
  ],
  menuCamera: [
    { position: [-24, 5, 11], target: [-6, 1, -2] },
    { position: [-10, 8.6, 12.5], target: [2, 0.5, -1] },
    { position: [8, 9, 12], target: [-3, 0, 0] },
    { position: [23, 6, 9], target: [6, 0.5, -1] },
    { position: [25, 4.4, -8], target: [8, 0, 2] },
    { position: [10, 8.6, -12.5], target: [-2, 0.5, 1] },
    { position: [-8, 9, -12], target: [3, 0, 0] },
    { position: [-24, 6, -9], target: [-8, 0.5, 2] },
  ],
}

/** One long side of the main hall: ground, walkway above, and the wall behind. For the north. */
function quay(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.box('concrete', [-46, 46], [-10, 20], z(-28, -26))
  b.box('concreteDark', [-30, 30], [-10, -0.6], z(-26, -9))
  b.box('concreteFloor', [-30, 30], [-0.6, 0], z(-26, -9))
  b.decor('hazard', [-30, 30], [0, 0.012], z(-9.4, -9))

  const deck = [5.6, 6] as const
  b.box('grate', [-30, 30], deck, z(-26, -21))
  b.decor('paintedSteel', x(-30, 20), [5.3, 6.03], z(-21, -20.88))
  b.decor('paintedSteel', x(24, 30), [5.3, 6.03], z(-21, -20.88))
  b.slope('stairs', 'concrete', x(8, 20), [0, 6], z(-21, -18), facing(s, '+x'), 24)
  b.box('grate', x(20, 24), deck, z(-21, -18))
  b.box('steel', x(23.6, 23.94), [0, 5.6], z(-18.4, -18.06))
  for (const at of [-26, -14, 4, 27]) {
    b.column('concrete', [s * at, s * -21.7], [0, 5.6], 0.5)
    b.column('hazard', [s * at, s * -21.7], [0.9, 1.4], 0.53, 8, true)
  }

  b.container(x(-20, -14.6), [0, 2.6], z(-14, -11.6))
  b.container(x(-27.4, -25), [0, 2.6], z(-19.6, -14.2))
  b.container(x(3.4, 8.8), [0, 2.6], z(-16.8, -14.4))
  b.container(x(4.4, 9.8), [2.6, 5.2], z(-16.6, -14.2))
  b.box('concreteDark', x(18, 21), [0, 1.2], z(-12, -10.4))

  // Buttresses, pipes and the rails of the crane.
  for (const at of [-24, -12, 12, 24]) b.box('concreteDark', [at - 0.6, at + 0.6], [9.8, 18], z(-26, -25))
  for (const at of [-18, 0, 18]) b.box('concreteDark', [at - 0.6, at + 0.6], [16.6, 18], z(-26, 0))
  b.pipe('steel', 0.35, [-29.4, 10.6, s * -25.4], [29.4, 10.6, s * -25.4])
  b.pipe('rust', 0.22, [-29.4, 11.4, s * -25.6], [29.4, 11.4, s * -25.6])
  b.decor('corrugated', [-29.9, 29.9], [0, 3.4], z(-26, -25.95))
  b.cabinet('z', s * -26, s, s * -10, 0)
  b.cabinet('z', s * -26, s, s * 14.5, 0)

  for (const at of [-22, -8, 8, 22]) b.tube('x', [at, 17.4, s * -14], 8, LIGHT_NEUTRAL, 230, 32, 'glowWhite')
  for (const at of [-19, 0, 19]) b.tube('x', [at, 5.3, s * -23.6], 5, LIGHT_NEUTRAL, 22, 14, 'glowWhite')
  for (const at of [-28, 10]) b.lamp([s * at, 4.3, s * -26], [0, s], LIGHT_RED, 9, 11, 'glowRed')
}

/** Bottom of the dock and the ways out of it. For the west and the north wall. */
function dock(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.slope('ramp', 'concrete', x(-30, -20), [-6, 0], z(4, 9), facing(s, '-x'))
  b.slope('stairs', 'concrete', x(-21, -11), [-6, 0], z(-9, -6.6), facing(s, '+x'), 24)
  // Blocks carrying the hull.
  for (const at of [-6, -13]) b.box('concreteDark', x(at - 1, at + 1), [-6, -4.4], [-2.6, 2.6])
  b.tube('x', [s * -15, 17.4, 0], 9, LIGHT_COLD, 230, 32, 'glowCold')
  for (const at of [-24, -8, 6, 16]) {
    b.decor('concreteDark', x(at - 0.35, at + 0.35), [-6, -0.6], z(-9, -8.75))
    b.lamp([s * (at + 3), -2, s * -9], [0, s], at === 6 ? LIGHT_RED : LIGHT_NEUTRAL, 10, 13, 'glowWhite')
  }
  b.pipe('rust', 0.24, [s * -9, -1.2, s * -8.7], [s * 19, -1.2, s * -8.7])
  b.lamp([s * -30, -2.4, s * -2], [s, 0], LIGHT_RED, 9, 12, 'glowRed')
}

/** One half of the submarine, cut open toward the middle. For the bow, in the west. */
function hull(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  const slice = (
    material: 'steel' | 'rust' | 'concreteDark' | 'glowOrange',
    from: number,
    to: number,
    radius: number,
    decorative = false,
  ) => b.cylinder(material, [s * from, HULL_HEIGHT, 0], [s * to, HULL_HEIGHT, 0], radius, 24, decorative)
  slice('steel', -2.4, -17, HULL_RADIUS)
  slice('steel', -17, -18.6, 3.1)
  slice('steel', -18.6, -20, 2.2)
  slice('rust', -20, -20.8, 1.1)
  for (const at of [-4.6, -8, -11.4, -14.8]) slice('rust', at, at - 0.3, HULL_RADIUS + 0.05, true)

  // The cut: a rim still hot, then the decks inside.
  slice('glowOrange', -2.4, -2.38, HULL_RADIUS, true)
  slice('concreteDark', -2.38, -2.34, HULL_RADIUS - 0.16, true)
  for (const y of [-3.9, -2.2, -0.5]) b.decor('steel', x(-2.34, -2.28), [y, y + 0.16], [-2.9, 2.9])
  for (const at of [-1.7, 0.1, 1.6]) b.decor('rust', x(-2.34, -2.28), [-5, 0.7], [at, at + 0.12])
  b.lights.push({ position: [s * -1.2, -1.4, s * 1.4], color: LIGHT_ORANGE, intensity: 20, range: 14 })

  // Walkable deck.
  b.box('grate', x(-16, -2.4), [0.6, 1.6], [-2.2, 2.2])
  b.decor('hazard', x(-2.7, -2.4), [1.6, 1.612], [-2.2, 2.2])
  b.slope('ramp', 'paintedSteel', x(-7, -4.5), [0, 1.6], z(-9, -2.2), facing(s, '+z'))
  if (s === 1) {
    // Sail, with its masts.
    b.box('steel', [-12.4, -8.2], [1.6, 4.6], [-1, 1])
    b.box('rust', [-11.8, -9], [4.6, 4.8], [-0.8, 0.8])
    for (const at of [-11.2, -10.3, -9.6]) b.column('steel', [at, 0], [4.8, 6.4 + (at + 11.2)], 0.09, 8, true)
    b.decor('glowRed', [-12.46, -12.4], [4.1, 4.2], [-0.3, 0.3])
  } else {
    // Missile hatches: the same cover on the other half.
    b.box('steel', [8.2, 12.4], [1.6, 3.4], [-1, 1])
    for (const at of [9.2, 11.4]) b.column('rust', [at, 0], [3.4, 3.7], 0.8, 16)
    b.box('steel', [13, 13.3], [1.6, 2.3], [-0.5, 0.5])
  }
}

/** Hall at one end, on two floors: home of a team. For the west. */
function yard(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  const isHot = s === 1
  const light = isHot ? LIGHT_ORANGE : LIGHT_COLD
  const glow = isHot ? 'glowOrange' : 'glowCold'
  b.box('concrete', x(-48, -46), [-10, 20], [-28, 28])
  b.box('concreteDark', x(-46, -30), [-10, -0.6], [-26, 26])
  b.box('concreteFloor', x(-46, -30), [-0.6, 0], [-26, 26])
  b.box('concreteDark', x(-46, -32), [12, 20], [-26, 26])
  b.wall(
    'concrete',
    'z',
    x(-32, -30),
    [-26, 26],
    [0, 18],
    [
      { along: z(-22, -16), y: [0, 4.4] },
      { along: z(4, 9), y: [0, 4.4] },
      { along: z(16, 22), y: [0, 4.4] },
      { along: z(-24.5, -21.5), y: [6, 9.4] },
      { along: [-4, 4], y: [6, 9.6] },
      { along: z(21.5, 24.5), y: [6, 9.4] },
    ],
  )

  b.box('concreteFloor', x(-46, -32), [5.5, 6], z(-26, -12))
  b.box('concreteFloor', x(-46, -32), [5.5, 6], z(12, 26))
  b.box('grate', x(-46, -42), [5.6, 6], [-12, 12])
  b.box('grate', x(-42, -32), [5.6, 6], [-1.6, 1.6])
  for (const at of [-1.72, 1.6]) b.decor('paintedSteel', x(-42, -32), [5.3, 6.03], [at, at + 0.12])
  b.decor('paintedSteel', x(-42, -41.88), [5.3, 6.03], [-12, -1.72])
  b.decor('paintedSteel', x(-42, -41.88), [5.3, 6.03], [1.72, 12])
  for (const at of [-12, 11.88]) b.decor('hazard', x(-38, -32), [5.45, 6.02], [at, at + 0.12])
  b.slope('stairs', 'concrete', x(-41.5, -38), [0, 6], z(-12, 0), facing(s, '-z'), 24)
  b.slope('ramp', 'concrete', x(-41.5, -38), [0, 6], z(0, 12), facing(s, '+z'))
  for (const at of [-13, 13])
    for (const along of [-44.6, -33.4]) b.column('concrete', [s * along, at], [0, 5.5], 0.5)
  b.gate(s * -41, s * -25, light)
  b.container(x(-37.4, -35), [0, 2.6], z(20, 25.4))

  if (isHot) {
    b.box('rust', [-46, -44.4], [0, 4.6], [-6, 6])
    for (const at of [-4.4, -1.5, 1.5, 4.4]) {
      b.decor('steel', [-44.4, -44.2], [0.5, 2.4], [at - 0.95, at + 0.95])
      b.decor('glowOrange', [-44.2, -44.16], [0.9, 1.9], [at - 0.65, at + 0.65])
      for (const bar of [-0.35, 0, 0.35])
        b.decor('steel', [-44.16, -44.08], [0.8, 2], [at + bar - 0.05, at + bar + 0.05])
      b.lights.push({ position: [-43.6, 1.4, at], color: LIGHT_ORANGE, intensity: 11, range: 13 })
    }
  } else {
    for (const at of [-4, 0, 4]) {
      b.column('paintedSteel', [44.3, at], [0.3, 4.6], 1.5, 20)
      b.column('steel', [44.3, at], [0, 0.3], 1.65, 20)
      for (const y of [1.4, 3.4]) b.column('steel', [44.3, at], [y, y + 0.16], 1.56, 20, true)
      b.lights.push({ position: [42.2, 2.4, at], color: LIGHT_COLD, intensity: 9, range: 12 })
    }
  }
  b.decor(isHot ? 'corrugated' : 'tile', x(-46, -45.95), [6, 7.2], [-25.9, 25.9])
  for (const end of SIDES)
    b.decor(isHot ? 'corrugated' : 'tile', x(-45.9, -32.1), [0, 3.2], range(end * 26, end * 25.95))
  b.fanHousing('x', 0, 9, s * -46, s, 1.7)

  // Control desk under its monitors.
  b.box('steel', x(-37.8, -33.3), [6, 6.9], z(-26, -25.2))
  b.decor('paintedSteel', x(-37.8, -33.3), [6.9, 6.97], z(-26, -25.1))
  for (const at of [-36.5, -34.6])
    b.decor('concreteDark', x(at - 0.85, at + 0.85), [7.4, 8.6], z(-26, -25.93))

  b.pipe('steel', 0.3, [s * -32.6, 11, -25.4], [s * -32.6, 11, 25.4])
  for (const at of [-19, 0, 19]) b.tube('z', [s * -38.6, 11.6, at], 7, light, 105, 20, glow)
  for (const at of [-19, 19]) b.tube('x', [s * -39, 5.2, at], 5, light, 24, 15, glow)
  for (const at of [-10, 1, 12]) b.lamp([s * -30, 5.1, s * at], [s, 0], light, 14, 14, glow)
}

/** Bridge over the dock, below the crane that lifts what is cut from the hull. */
function crane(): void {
  b.box('grate', [-2, 2], [5.6, 6], [-21, 21])
  for (const at of [-2.12, 2]) b.decor('paintedSteel', [at, at + 0.12], [5.3, 6.03], [-20.88, 20.88])
  for (const z of [-14, -7, 7, 14])
    for (const x of [-2.06, 2.06]) b.cylinder('steel', [x, 6, z], [x, 12.4, z], 0.05, 6, true)

  b.box('paintedSteel', [-3.2, -2.3], [12.4, 13.6], [-26, 26])
  b.box('paintedSteel', [2.3, 3.2], [12.4, 13.6], [-26, 26])
  b.box('steel', [-3.3, 3.3], [13.6, 14.6], [-2, 2])
  b.box('rust', [-1.2, 1.2], [14.6, 15.4], [-1.2, 1.2])
  // A plate of the hull on its way up.
  b.box('rust', [-1.5, 1.5], [9.6, 11.4], [-0.12, 0.12])
  for (const x of [-1.2, 1.2]) b.cylinder('steel', [x, 11.4, 0], [x * 0.3, 13.6, 0], 0.05, 6, true)
  for (const z of [-20, 20]) b.lamp([0, 12.9, z], [0, -Math.sign(z)], LIGHT_RED, 12, 14, 'glowRed')
}

function typography(): void {
  for (const s of SIDES) {
    const inward = s === 1 ? SOUTH : NORTH
    b.text('DRYDOCK', [0, 13.6, s * -25.98], inward, 14, 2.8, PAINT_WHITE)
    b.text(s === 1 ? 'NORTH QUAY' : 'SOUTH QUAY', [s * -20, 8.2, s * -25.98], inward, 8, 1.4, PAINT_YELLOW)
    const team = s === 1 ? PAINT_ORANGE : PAINT_COLD
    const name = s === 1 ? 'FURNACE' : 'COOLANT'
    const [out, back] = s === 1 ? [EAST, WEST] : [WEST, EAST]
    b.text(name, [s * -29.98, 14, 0], out, 13, 2.8, team)
    b.text(name, [s * -45.98, 10, s * 8], out, 9, 2, team)
    b.text('31', [s * -29.98, 13, s * 18], out, 4.4, 3.4, PAINT_RED)
    b.text('DOCK', [s * -32.02, 5, s * 6.5], back, 2.4, 0.55, PAINT_WHITE)
    b.text('QUAY', [s * -32.02, 5, s * -19], back, 2.4, 0.5, PAINT_WHITE)
    b.text('QUAY', [s * -32.02, 5, s * 19], back, 2.4, 0.5, PAINT_WHITE)
    b.text('NO STEP', [s * -3.6, 1.62, 0], SKY, 2, 0.6, PAINT_RED, s === 1 ? EAST : WEST)
    b.text(s === 1 ? 'D-1' : 'D-2', [s * -10, 0.02, s * -10.6], SKY, 2.6, 1.3, PAINT_WHITE, inward)
    b.text('MIND THE EDGE', [s * 12, 0.02, s * -10], SKY, 5, 0.6, PAINT_YELLOW, inward)
  }
}
