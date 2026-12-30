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
 * TERMINAL 47 — underground freight terminal between two vaults. Made for capturing flags.
 * Layout and intentions: docs/MAP_DESIGN.md.
 *
 * -Z is north. Floors: tunnels and SUMP y=-5, ground y=0, galleries y=5. The gameplay is the same after
 * half a turn: everything is described for the west, then turned. Run `pnpm bake` after any change.
 */

const b = new MapBuilder()

for (const side of SIDES) {
  ground(side)
  hall(side)
  gallery(side)
  train(side)
  vault(side)
}
sump()
bridge()
typography()

export const TERMINAL_47: MapDefinition = {
  id: 'terminal-47',
  name: 'TERMINAL 47',
  bounds: { min: [-52, -7, -24], max: [52, 16, 24] },
  brushes: quantize(b.brushes),
  decals: b.decals,
  bakedLights: quantize(b.lights),
  dynamicLights: [
    { position: [0, -3.4, 0], color: LIGHT_RED, intensity: 20, range: 12, animation: 'pulse' },
    { position: [-49.6, 4, 0], color: LIGHT_ORANGE, intensity: 22, range: 14, animation: 'pulse' },
    { position: [49.6, 4, 0], color: LIGHT_COLD, intensity: 22, range: 14, animation: 'pulse' },
  ],
  effects: [
    { type: 'steam', position: [0, -5, 7.5], height: 4, radius: 1.2 },
    { type: 'steam', position: [0, -5, -7.5], height: 4, radius: 1.2 },
    ...everywhere<MapDefinition['effects'][number]>((s) => [
      { type: 'fan', position: turned(s, [-14, 11, -23.75]), axis: 'z', radius: 1.7, speed: s * 1.7 },
      {
        type: 'shaft',
        from: turned(s, [-15, 15.4, -2]),
        to: turned(s, [-12, 0.2, 2]),
        radius: [1.3, 4],
        color: LIGHT_COLD,
      },
      { type: 'beacon', position: turned(s, [-30.4, 9.4, 0]) },
      { type: 'beacon', position: turned(s, [-51.4, 11.2, 8]) },
      { type: 'screen', position: turned(s, [-40, 7.2, 23.92]), yaw: turnedYaw(s, 0), width: 1.5, height: 1 },
      { type: 'screen', position: turned(s, [-38, 7.2, 23.92]), yaw: turnedYaw(s, 0), width: 1.5, height: 1 },
    ]),
  ],
  ambience: [
    { sound: 'pump', position: [0, -4, 0], volume: 0.8 },
    ...everywhere<MapDefinition['ambience'][number]>((s) => [
      { sound: 'fan', position: turned(s, [-14, 11, -23.75]), volume: 0.7 },
      { sound: s === 1 ? 'furnace' : 'core', position: turned(s, [-51, 5, 0]), volume: 0.8 },
      { sound: 'buzz', position: turned(s, [-20, 4.4, 21]), volume: 0.5 },
      { sound: 'steam', position: turned(s, [0, -4, 7.5]), volume: 0.4 },
    ]),
  ],
  spawns: everywhere<SpawnPoint>((s) =>
    (
      [
        [[-49, 0.02, 10], -90],
        [[-49, 0.02, -12], -90],
        [[-37, 0.02, 8], 0],
        [[-46, 5.02, 21.5], -90],
        [[-50.5, 5.02, -14], 180],
        [[-40, 5.02, 14.5], -90],
        [[-27, 0.02, -2.5], -90],
        [[-21, 5.02, 21.5], -90],
      ] as const
    ).map(([position, yaw]) => ({ position: turned(s, position), yaw: turnedYaw(s, yaw) })),
  ),
  jumpPads: everywhere<JumpPad>((s) => [
    {
      id: s === 1 ? 'west-sump-lift' : 'east-sump-lift',
      position: turned(s, [2.8, -5, 1.6]),
      radius: 1,
      target: turned(s, [-10, 0, 1.6]),
      apex: 2,
    },
    {
      id: s === 1 ? 'north-bridge-lift' : 'south-bridge-lift',
      position: turned(s, [-9, 0, -14]),
      radius: 1.1,
      target: turned(s, [0, 5, -11]),
      apex: 1.8,
    },
  ]),
  teleporters: [],
  killVolumes: [],
  flags: [
    [-46, 1, 0],
    [46, 1, 0],
  ],
  items: [
    // One of each, in the middle: above the hole and at the bottom of it.
    { item: 'overcharge', position: [0, 5, 0] },
    { item: 'armorHeavy', position: [0, -5, 0] },
    ...everywhere<ItemSpawn>((s) =>
      (
        [
          ['demolisher', [-17, 0, 0]],
          ['breacher', [-38, 0, -12]],
          ['foundry', [-34, 5, 0]],
          ['lancer', [-10, 5, 21.5]],
          ['arc9', [-20, -5, 18]],
          ['armorLight', [-50.5, 5, -6]],
          ['healthLarge', [-34, 0, 21.8]],
          ['healthMedium', [-27, 0, 13]],
          ['healthMedium', [0, -5, 13]],
          ['healthMedium', [8, 5, 21.5]],
          ['armorShard', [0, 5, 7]],
          ['armorShard', [0, 5, 9.5]],
          ['armorShard', [0, 5, 12]],
          ['healthSmall', [-50.5, 5, 0]],
          ['healthSmall', [-50.5, 5, 2]],
          ['healthSmall', [-50.5, 5, 4]],
          ['riveterAmmo', [-36, 0, -6]],
          ['demolisherAmmo', [-46, 5, 15]],
          ['lancerAmmo', [-34, 5, 8]],
          ['breacherAmmo', [-14, 0, 21.5]],
          ['arc9Ammo', [-23, 0, -7]],
          ['foundryAmmo', [-29, -5, 18]],
        ] as const
      ).map(([item, position]) => ({ item, position: turned(s, position) })),
    ),
  ],
  targets: everywhere<TrainingTarget>((s) => [
    { position: turned(s, [-20, 0, -3]), moveTo: turned(s, [-20, 0, 3]), period: 4, health: 100 },
    { position: turned(s, [-26, 5, 21.5]), moveTo: turned(s, [-16, 5, 21.5]), period: 6, health: 100 },
    { position: turned(s, [-50.5, 5, 8]), health: 100 },
    { position: turned(s, [-38, 0, 0]), health: 100 },
  ]),
  areas: [
    { name: 'FURNACE VAULT', volume: { min: [-52, -0.5, -24], max: [-31, 16, 24] } },
    { name: 'COOLANT VAULT', volume: { min: [31, -0.5, -24], max: [52, 16, 24] } },
    { name: 'THE SUMP', volume: { min: [-5, -7, -20], max: [5, -0.5, 20] } },
    { name: 'SOUTH TUNNEL', volume: { min: [-52, -7, 10], max: [0, -0.5, 24] } },
    { name: 'NORTH TUNNEL', volume: { min: [0, -7, -24], max: [52, -0.5, -10] } },
    { name: 'SIGNAL BRIDGE', volume: { min: [-3, 4.5, -19], max: [3, 16, 19] } },
    { name: 'SOUTH GALLERY', volume: { min: [-31, 4.5, 15], max: [31, 16, 24] } },
    { name: 'NORTH GALLERY', volume: { min: [-31, 4.5, -24], max: [31, 16, -15] } },
    { name: 'TRAIN HALL', volume: { min: [-31, -0.5, -24], max: [31, 16, 24] } },
  ],
  reflections: [-12, 4, -4],
  rooms: [
    {
      id: 'terminal-47-hall',
      volumes: [{ min: [-31, -6, -25], max: [31, 16.5, 25] }],
      reflections: [-12, 4, -4],
    },
    {
      id: 'terminal-47-west',
      volumes: [{ min: [-53, -6, -25], max: [-31, 13.5, 25] }],
      reflections: [-40, 4, -8],
    },
    {
      id: 'terminal-47-east',
      volumes: [{ min: [31, -6, -25], max: [53, 13.5, 25] }],
      reflections: [40, 4, 8],
    },
  ],
  menuCamera: [
    { position: [-24, 7.6, 11], target: [-6, 1, -2] },
    { position: [-8, 9.4, 13], target: [3, 1, -3] },
    { position: [8, 9.4, 13], target: [-3, 1, -3] },
    { position: [24, 7.6, 11], target: [4, 1.5, -4] },
    { position: [24, 7.6, -11], target: [6, 1, 2] },
    { position: [8, 9.4, -13], target: [-3, 1, 3] },
    { position: [-8, 9.4, -13], target: [3, 1, 3] },
    { position: [-24, 7.6, -11], target: [-4, 1.5, 4] },
  ],
}

/** What one walks on, and the tunnel through it. */
function ground(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  const solid = (along: readonly [number, number], across: readonly [number, number]) => {
    b.box('concreteDark', along, [-9, -0.6], across)
    b.box('concreteFloor', along, [-0.6, 0], across)
  }
  solid(x(-52, -5), z(-24, 16))
  solid(x(-52, -5), z(20, 24))
  solid(x(-52, -43), z(16, 20))
  solid(x(-5, 5), z(20, 24))
  b.box('concrete', x(-43, -5), [-9, -5], z(16, 20))
  b.box('concreteFloor', x(-34, -5), [-0.6, 0], z(16, 20))
  b.box('concreteFloor', x(-5, 5), [-0.6, 0], z(5, 20))
  b.slope('stairs', 'concrete', x(-43, -34), [-5, 0], z(16, 20), facing(s, '-x'), 20)

  // Edges of the stairwell, then the inside of the tunnel.
  b.decor('hazard', x(-43, -34), [0, 0.012], z(15.65, 16))
  b.decor('hazard', x(-43, -34), [0, 0.012], z(20, 20.35))
  for (const at of [-30, -22, -14]) {
    b.decor('concreteDark', x(at - 0.3, at + 0.3), [-5, -0.6], z(16, 16.25))
    b.decor('concreteDark', x(at - 0.3, at + 0.3), [-5, -0.6], z(19.75, 20))
  }
  b.pipe('rust', 0.2, [s * -33, -1.1, s * 16.5], [s * -5, -1.1, s * 16.5])
  for (const at of [-28, -18, -8])
    b.lamp(
      [s * at, -1.9, s * 20],
      [0, -s],
      at === -18 ? LIGHT_NEUTRAL : LIGHT_RED,
      9,
      11,
      at === -18 ? 'glowWhite' : 'glowRed',
    )
}

/** Outer walls, ceiling and light of the train hall. For the north, which is the side of the west stairs. */
function hall(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.box('concrete', [-52, 52], [-9, 18], z(-26, -24))
  b.box('concreteDark', [-32, 32], [16, 18], z(-24, 0))
  for (const at of [-24, -8, 8, 24]) b.box('concreteDark', [at - 0.6, at + 0.6], [14.4, 16], z(-24, 0))
  for (const at of [-27, -19, 19, 27]) b.box('concreteDark', x(at - 0.5, at + 0.5), [8.8, 16], z(-24, -23))
  b.fanHousing('z', s * -14, 11, s * -24, s, 1.7)
  b.decor('corrugated', [-29.9, 29.9], [0, 3.4], z(-24, -23.95))
  b.pipe('steel', 0.34, [-29.4, 9.6, s * -23.4], [29.4, 9.6, s * -23.4])
  b.pipe('rust', 0.2, [-29.4, 10.3, s * -23.6], [29.4, 10.3, s * -23.6])
  b.cabinet('z', s * -24, s, s * -9, 0)
  b.cabinet('z', s * -24, s, s * 20, 0)

  for (const at of [-22, 0, 22]) b.tube('x', [at, 15.4, s * -13], 8, LIGHT_NEUTRAL, 190, 30, 'glowWhite')
  b.tube('x', [s * -14, 15.4, 0], 9, LIGHT_COLD, 190, 30, 'glowCold')
  for (const at of [-22, -2, 20]) b.tube('x', [s * at, 4.3, s * -21.5], 5, LIGHT_NEUTRAL, 22, 14, 'glowWhite')
  b.box('concreteDark', x(-24, -21), [0, 1.2], z(-13, -11.4))
  b.container(x(-17, -11.6), [0, 2.6], z(4, 6.2))
}

/** Upper way from a vault to the stairs in front of the other one. For the south, from the west. */
function gallery(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.box('grate', [-30, 30], [4.6, 5], z(19, 24))
  b.box('grate', x(12, 16), [4.6, 5], z(15.5, 19))
  b.slope('stairs', 'concrete', x(16, 28), [0, 5], z(15.5, 19), facing(s, '-x'), 20)
  b.decor('paintedSteel', x(-30, -2), [4.3, 5.03], z(18.88, 19))
  b.decor('paintedSteel', x(2, 12), [4.3, 5.03], z(18.88, 19))
  b.decor('paintedSteel', x(12, 16), [4.3, 5.03], z(15.38, 15.5))
  b.decor('paintedSteel', x(11.88, 12), [4.3, 5.03], z(15.38, 19))
  b.box('steel', x(12.1, 12.44), [0, 4.6], z(15.6, 15.94))
  for (const at of [-26, -16, -5, 6, 29]) {
    b.column('concrete', [s * at, s * 19.7], [0, 4.6], 0.45)
    b.column('hazard', [s * at, s * 19.7], [0.9, 1.4], 0.48, 8, true)
  }
}

/** Wagons that never left, on their rails. For the south track. */
function train(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  for (const at of [7.1, 9.1]) b.decor('steel', [-29.8, 29.8], [0, 0.1], z(at - 0.05, at + 0.05))
  for (let at = -29; at < 30; at += 1.5)
    b.decor('concreteDark', [at - 0.15, at + 0.15], [0, 0.04], z(6.5, 9.7))
  for (const [from, to] of [
    [-26, -16.5],
    [-14.5, -5.5],
  ] as const) {
    b.box('steel', x(from, to), [0, 1], z(6.9, 9.3))
    b.container(x(from + 0.2, to - 0.2), [1, 3.4], z(6.7, 9.5))
    for (const wheel of [from + 1.2, from + 2.6, to - 2.6, to - 1.2])
      for (const side of [6.85, 9.35])
        b.cylinder(
          'rust',
          [s * wheel, 0.5, s * (side - 0.06)],
          [s * wheel, 0.5, s * (side + 0.06)],
          0.48,
          14,
          true,
        )
  }
  // Coupling: a step to climb on the roofs.
  b.box('steel', x(-16.5, -14.5), [0, 0.6], z(7.7, 8.5))
  b.box('paintedSteel', x(-5.5, -3.9), [0, 1.2], z(7.1, 9.1))
  b.box('paintedSteel', x(-5.5, -4.7), [1.2, 2.3], z(7.1, 9.1))
  // An empty flat wagon further along the same track.
  b.box('steel', x(8, 18), [0, 1], z(6.9, 9.3))
  b.box('rust', x(12.4, 14.4), [1, 2.2], z(7.4, 8.8))
}

/** Home of a team, around its flag. For the west. */
function vault(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  const isHot = s === 1
  const light = isHot ? LIGHT_ORANGE : LIGHT_COLD
  const glow = isHot ? 'glowOrange' : 'glowCold'
  b.box('concrete', x(-54, -52), [-9, 18], [-26, 26])
  b.box('concreteDark', x(-52, -32), [13, 18], [-24, 24])
  b.wall(
    'concrete',
    'z',
    x(-32, -30),
    [-24, 24],
    [0, 16],
    [
      { along: [-3, 3], y: [0, 4] },
      { along: z(-20, -15), y: [0, 4] },
      { along: [-3.5, 3.5], y: [5, 8.4] },
      { along: z(19.5, 23.5), y: [5, 8.4] },
    ],
  )

  // The stand of the flag.
  b.box('concrete', x(-48.5, -43.5), [0, 1], [-2.5, 2.5])
  b.slope('ramp', 'paintedSteel', x(-43.5, -40.5), [0, 1], [-1.6, 1.6], facing(s, '-x'))
  b.decor('hazard', x(-48.5, -43.5), [1, 1.012], z(2.2, 2.5))
  b.decor('hazard', x(-48.5, -43.5), [1, 1.012], z(-2.5, -2.2))
  b.column(glow, [s * -46, 0], [1, 1.015], 0.95, 24, true)
  b.column('steel', [s * -46, 0], [1, 1.03], 0.7, 24, true)
  for (const at of [-2.1, 2.1]) {
    b.box('steel', x(-48.4, -47.9), [1, 2.6], [at - 0.25, at + 0.25])
    b.decor(glow, x(-47.9, -47.86), [1.3, 2.4], [at - 0.06, at + 0.06])
  }

  // Upper floor: a room in the south, a way along the back wall and a balcony above the main door.
  b.box('concreteFloor', x(-52, -32), [4.5, 5], z(12, 24))
  b.box('grate', x(-52, -49), [4.6, 5], z(-24, 12))
  b.box('grate', x(-36, -32), [4.6, 5], z(-5, 12))
  b.slope('stairs', 'concrete', x(-49, -37), [0, 5], z(-24, -20.5), facing(s, '-x'), 20)
  b.decor('paintedSteel', x(-49, -48.88), [4.3, 5.03], z(-20.5, 12))
  b.decor('paintedSteel', x(-36.12, -36), [4.3, 5.03], z(-5, 12))
  b.decor('paintedSteel', x(-36.12, -32), [4.3, 5.03], z(-5.12, -5))
  b.decor('hazard', x(-48.88, -36.12), [4.45, 5.02], z(11.88, 12))
  for (const at of [-45, -36]) b.column('concrete', [s * at, s * 12.8], [0, 4.5], 0.5)
  b.box('steel', x(-35.9, -35.56), [0, 4.6], z(-4.9, -4.56))

  b.container(x(-41, -35.6), [0, 2.6], z(-16.4, -14.2))
  b.box('rust', x(-51.6, -49.4), [0, 1.3], z(14, 16.4))
  b.box('concreteDark', x(-40, -38.4), [0, 1.2], z(4, 6.6))

  // Control desk under its monitors.
  b.box('steel', x(-41.2, -36.8), [5, 5.9], z(23.2, 24))
  b.decor('paintedSteel', x(-41.2, -36.8), [5.9, 5.97], z(23.1, 24))
  for (const at of [-40, -38]) b.decor('concreteDark', x(at - 0.85, at + 0.85), [6.6, 7.8], z(23.93, 24))

  // The door of the vault, never opened: a wheel of steel on the back wall.
  b.cylinder('steel', [s * -52, 8.4, 0], [s * -51.7, 8.4, 0], 3.1, 32, true)
  b.cylinder(isHot ? 'rust' : 'paintedSteel', [s * -51.7, 8.4, 0], [s * -51.5, 8.4, 0], 2.6, 32, true)
  b.cylinder(glow, [s * -51.5, 8.4, 0], [s * -51.46, 8.4, 0], 0.5, 20, true)
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2
    const [up, across] = [Math.cos(angle), Math.sin(angle)]
    b.cylinder(
      'steel',
      [s * -51.45, 8.4 + up * 0.8, across * 0.8],
      [s * -51.45, 8.4 + up * 2.9, across * 2.9],
      0.13,
      8,
      true,
    )
  }
  b.lights.push({ position: [s * -49.8, 8.4, 0], color: light, intensity: 30, range: 16 })

  b.decor(isHot ? 'corrugated' : 'tile', x(-52, -51.95), [0, 3.4], [-23.9, 23.9])
  for (const end of SIDES)
    b.decor(isHot ? 'corrugated' : 'tile', x(-51.9, -32.1), [0, 3.4], range(end * 24, end * 23.95))
  b.pipe('steel', 0.3, [s * -32.7, 11.6, -23.4], [s * -32.7, 11.6, 23.4])
  b.pipe('rust', 0.2, [s * -51.4, 12.2, -23.4], [s * -51.4, 12.2, 23.4])
  for (const at of [-15, 0, 15]) b.tube('z', [s * -42, 12.6, s * at], 7, light, 110, 21, glow)
  b.tube('x', [s * -42, 4.2, s * 14], 5, light, 26, 15, glow)
  b.tube('x', [s * -39, 4.2, s * 22], 4, LIGHT_NEUTRAL, 18, 13, 'glowWhite')
  for (const at of [-17.5, 0]) b.lamp([s * -30, 4.75, s * at], [s, 0], light, 12, 13, glow)
  b.lamp([s * -30, 3.4, s * 10], [s, 0], light, 12, 13, glow)
}

/** Where both tunnels meet, below the middle of the hall. */
function sump(): void {
  b.box('concrete', [-5, 5], [-9, -5], [-20, 20])
  b.holeBand([-5, 5], [-5, 5])
  for (const s of SIDES) {
    b.pipe('steel', 0.3, [s * 4.5, -1.3, -15.4], [s * 4.5, -1.3, 15.4])
    b.lamp([0, -1.9, s * 20], [0, -s], LIGHT_RED, 9, 12, 'glowRed')
    for (const z of [-10, 10]) b.lamp([s * -5, -2, z], [s, 0], LIGHT_COLD, 8, 11, 'glowCold')
    b.box('steel', [s * 2.6 - 0.5, s * 2.6 + 0.5], [-5, -3.9], [s * 9 - 0.9, s * 9 + 0.9])
  }
  b.lights.push({ position: [0, -2.4, 0], color: LIGHT_NEUTRAL, intensity: 12, range: 14 })
}

/** Links both galleries, above the hole. */
function bridge(): void {
  b.box('grate', [-2, 2], [4.6, 5], [-19, 19])
  for (const at of [-2.12, 2]) b.decor('paintedSteel', [at, at + 0.12], [4.3, 5.03], [-19, 19])
  for (const z of [-15, -7.5, 7.5, 15])
    for (const x of [-2.06, 2.06]) b.cylinder('steel', [x, 5, z], [x, 16, z], 0.05, 6, true)
  // Signals, which gave the bridge its name.
  for (const s of SIDES) {
    b.box('concreteDark', [-1.6, 1.6], [8.2, 9.4], [s * 4 - 0.15, s * 4 + 0.15])
    for (const [i, glow] of (['glowRed', 'glowOrange', 'glowCold'] as const).entries())
      b.cylinder(glow, [(i - 1) * 0.95, 8.8, s * 4.15], [(i - 1) * 0.95, 8.8, s * 4.19], 0.3, 16, true)
    b.lights.push({ position: [0, 8.6, s * 5.2], color: LIGHT_RED, intensity: 8, range: 10 })
    for (const x of [-1.4, 1.4]) b.cylinder('steel', [x, 9.4, s * 4], [x, 16, s * 4], 0.05, 6, true)
  }
}

function typography(): void {
  for (const s of SIDES) {
    const inward = s === 1 ? SOUTH : NORTH
    const [out, back] = s === 1 ? [EAST, WEST] : [WEST, EAST]
    const team = s === 1 ? PAINT_ORANGE : PAINT_COLD
    const name = s === 1 ? 'FURNACE' : 'COOLANT'
    b.text('TERMINAL', [s * 3, 12.4, s * -23.98], inward, 13, 2.4, PAINT_WHITE)
    b.text(s === 1 ? 'PLATFORM 1' : 'PLATFORM 2', [s * 5, 7, s * -23.98], inward, 8, 1.3, PAINT_YELLOW)
    b.text(name, [s * -29.98, 11.4, 0], out, 14, 2.8, team)
    b.text('47', [s * -29.98, 11.4, s * 16], out, 4.4, 3.2, PAINT_RED)
    b.text('VAULT', [s * -29.98, 4.9, s * -10.5], out, 3.4, 0.8, team)
    b.text(name, [s * -51.98, 10.4, s * -12], out, 9, 2, team)
    b.text('HALL', [s * -32.02, 4.6, s * -9], back, 2.4, 0.6, PAINT_WHITE)
    b.text('GALLERY', [s * -32.02, 9.4, s * 21.5], back, 3.6, 0.6, PAINT_WHITE)
    b.text('TUNNEL', [s * -44.2, 0.02, s * 18], SKY, 3, 0.8, PAINT_YELLOW, s === 1 ? EAST : WEST)
    b.text('MIND THE GAP', [s * -6.4, 0.02, 0], SKY, 6, 0.7, PAINT_YELLOW, s === 1 ? EAST : WEST)
    b.text(s === 1 ? 'T-1' : 'T-2', [s * -18, 0.02, s * -12], SKY, 2.6, 1.3, PAINT_WHITE, inward)
  }
}
