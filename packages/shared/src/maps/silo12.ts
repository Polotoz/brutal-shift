import { MapBuilder, quantize } from './builder.ts'
import {
  EAST,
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
  SKY,
  SOUTH,
  WEST,
  type Side,
} from './palette.ts'
import type { MapDefinition } from './types.ts'

/*
 * SILO 12 — launch silo whose rocket never left. Small and vertical, for duels.
 * Layout and intentions: docs/MAP_DESIGN.md.
 *
 * -Z is north. Floors: FLAME TRENCH y=-4, ground y=0, balcony y=5, GANTRY y=10. Everything except the
 * items, the jump pads and the teleporter is the same after half a turn. Run `pnpm bake` after any change.
 */

const b = new MapBuilder()

shell()
for (const side of [1, -1] as const) {
  halls(side)
  shaft(side)
  silo(side)
  trench(side)
}
rocket()
typography()

export const SILO_12: MapDefinition = {
  id: 'silo-12',
  name: 'SILO 12',
  bounds: { min: [-20, -6, -20], max: [20, 18, 20] },
  brushes: quantize(b.brushes),
  decals: b.decals,
  bakedLights: quantize(b.lights),
  dynamicLights: [
    { position: [0, -2.2, 0], color: LIGHT_ORANGE, intensity: 26, range: 15, animation: 'pulse' },
    { position: [9, 3.8, 15.8], color: LIGHT_NEUTRAL, intensity: 12, range: 11, animation: 'flicker' },
  ],
  effects: [
    { type: 'fan', position: [19.75, 9, -5], axis: 'x', radius: 1.8, speed: 1.8 },
    { type: 'fan', position: [-19.75, 9, 5], axis: 'x', radius: 1.8, speed: -1.8 },
    { type: 'shaft', from: [19.4, 9, -5], to: [12.6, 0.3, -6], radius: [1.7, 3.2], color: LIGHT_NEUTRAL },
    { type: 'shaft', from: [-19.4, 9, 5], to: [-12.6, 0.3, 6], radius: [1.7, 3.2], color: LIGHT_NEUTRAL },
    { type: 'shaft', from: [6.6, 17.2, 0], to: [4.6, 0.2, 5.4], radius: [0.9, 2.8], color: LIGHT_COLD },
    { type: 'shaft', from: [-6.6, 17.2, 0], to: [-4.6, 0.2, -5.4], radius: [0.9, 2.8], color: LIGHT_COLD },
    { type: 'steam', position: [0, -4, 0], height: 4.5, radius: 1.8 },
    { type: 'steam', position: [2.4, 9.6, 1.2], height: 4, radius: 0.7 },
    { type: 'beacon', position: [-11.9, 10, -19.6] },
    { type: 'beacon', position: [11.9, 10, 19.6] },
    { type: 'screen', position: [-6.4, 7, -19.92], yaw: 180, width: 1.5, height: 1 },
    { type: 'screen', position: [-8.3, 7, -19.92], yaw: 180, width: 1.5, height: 1 },
    { type: 'screen', position: [6.4, 7, 19.92], yaw: 0, width: 1.5, height: 1 },
    { type: 'screen', position: [8.3, 7, 19.92], yaw: 0, width: 1.5, height: 1 },
  ],
  ambience: [
    { sound: 'furnace', position: [0, -2, 0], volume: 0.9 },
    { sound: 'steam', position: [2.4, 10, 1.2], volume: 0.5 },
    { sound: 'fan', position: [19.75, 9, -5], volume: 0.7 },
    { sound: 'fan', position: [-19.75, 9, 5], volume: 0.7 },
    { sound: 'buzz', position: [9, 3.8, 15.8], volume: 0.5 },
    { sound: 'portal', position: [0, 1.8, 18.8], volume: 0.8 },
    { sound: 'pump', position: [-12.5, 1.2, -18.5], volume: 0.7 },
  ],
  spawns: [
    { position: [-16, 0.02, -15], yaw: -90 },
    { position: [16, 0.02, 15], yaw: 90 },
    { position: [18, 0.02, -9], yaw: 180 },
    { position: [-18, 0.02, 9], yaw: 0 },
    { position: [-16, 5.02, -14], yaw: -90 },
    { position: [16, 5.02, 14], yaw: 90 },
    { position: [0, 0.02, -8.7], yaw: 90 },
    { position: [4, 10.02, -18], yaw: 180 },
    { position: [-4, 10.02, 18], yaw: 0 },
  ],
  jumpPads: [
    { id: 'trench-lift', position: [5, -4, 0], radius: 1, target: [8.7, 5, 0], apex: 1.8 },
    { id: 'gantry-lift', position: [-5.8, 0, -5.6], radius: 1, target: [0, 10, -6.2], apex: 1.5 },
  ],
  teleporters: [
    {
      id: 'service-gate',
      trigger: { min: [-1.6, 0, 18.6], max: [1.6, 3.4, 19] },
      destination: { position: [0, 10.02, -17.8], yaw: 180 },
    },
  ],
  killVolumes: [],
  items: [
    // The two strongest items are as far from each other as possible: nobody holds both.
    { item: 'overcharge', position: [0, -4, 0] },
    { item: 'armorHeavy', position: [-3, 10, 0] },
    { item: 'armorLight', position: [17.5, 0, -17.5] },
    { item: 'armorLight', position: [-16, 5, 14] },
    { item: 'demolisher', position: [-17.5, 0, 17] },
    { item: 'lancer', position: [9, 10, -14.5] },
    { item: 'breacher', position: [14, 0, 8] },
    { item: 'arc9', position: [-9, -4, 0] },
    { item: 'foundry', position: [-9, 5, -14] },
    { item: 'healthLarge', position: [18.4, 0, 0] },
    { item: 'healthMedium', position: [-18.4, 0, 0] },
    { item: 'healthMedium', position: [-14, 0, -8] },
    { item: 'healthMedium', position: [9, 0, 14] },
    { item: 'healthMedium', position: [9, 5, 14] },
    { item: 'armorShard', position: [0, 10, -8.8] },
    { item: 'armorShard', position: [0, 10, 8.8] },
    { item: 'armorShard', position: [0, 10, 6.4] },
    { item: 'healthSmall', position: [8.75, 5, -4] },
    { item: 'healthSmall', position: [8.75, 5, -2] },
    { item: 'healthSmall', position: [-8.75, 5, 4] },
    { item: 'healthSmall', position: [-8.75, 5, 2] },
    { item: 'riveterAmmo', position: [14, 5, 9.5] },
    { item: 'demolisherAmmo', position: [0, 5, -14.5] },
    { item: 'lancerAmmo', position: [0, 5, 14.5] },
    { item: 'breacherAmmo', position: [9, -4, 0] },
    { item: 'arc9Ammo', position: [6.2, 0, 6.2] },
    { item: 'foundryAmmo', position: [-14, 5, -9.5] },
  ],
  targets: [
    { position: [-5.5, 0, 8.6], moveTo: [3.5, 0, 8.6], period: 5, health: 100 },
    { position: [-6, 5, -16.5], moveTo: [6, 5, -16.5], period: 6, health: 100 },
    { position: [14, 5, 6], health: 100 },
    { position: [8.8, 5, -8.8], health: 100 },
    { position: [-2.5, 10, 14], moveTo: [-9.5, 10, 14], period: 5, health: 100 },
    { position: [-14, 0, 8], health: 100 },
  ],
  areas: [
    { name: 'FLAME TRENCH', volume: { min: [-20, -6, -3], max: [20, -0.5, 3] } },
    { name: 'GANTRY', volume: { min: [-20, 9.4, -20], max: [20, 18, 20] } },
    { name: 'SILO', volume: { min: [-11, -1, -11], max: [11, 18, 11] } },
    { name: 'NORTH STORE', volume: { min: [-20, -1, -20], max: [20, 18, -11] } },
    { name: 'SOUTH STORE', volume: { min: [-20, -1, 11], max: [20, 18, 20] } },
    { name: 'WEST SHAFT', volume: { min: [-20, -4, -11], max: [-11, 18, 11] } },
    { name: 'EAST SHAFT', volume: { min: [11, -4, -11], max: [20, 18, 11] } },
  ],
  reflections: [6.5, 3, 6.5],
  rooms: [
    {
      id: 'silo-12',
      volumes: [{ min: [-20.5, -6, -20.5], max: [20.5, 18.5, 20.5] }],
      reflections: [6.5, 3, 6.5],
    },
  ],
  menuCamera: [
    { position: [6.4, 3.2, 3.2], target: [-1, 5.5, -1] },
    { position: [3, 6.8, 6.4], target: [-1, 7, -2] },
    { position: [-3, 7.8, 6.4], target: [1, 8, -1] },
    { position: [-6.4, 12.4, 3], target: [1, 9, 0] },
    { position: [-6.4, 13.4, -3], target: [1, 8, 1] },
    { position: [-3, 8, -6.4], target: [1, 6, 1] },
    { position: [3, 6.8, -6.4], target: [-1, 4, 1] },
    { position: [6.4, 2.6, -3.2], target: [-2, 4.5, 1] },
  ],
}

function shell(): void {
  b.box('concrete', [-22, -20], [-7, 20], [-22, 22])
  b.box('concrete', [20, 22], [-7, 20], [-22, 22])
  b.box('concrete', [-20, 20], [-7, 20], [-22, -20])
  b.box('concrete', [-20, 20], [-7, 20], [20, 22])
  b.box('concreteDark', [-11.5, 11.5], [18, 20], [-11.5, 11.5])
  b.box('concreteDark', [-17, 17], [-7, -4], [-3, 3])
}

/** One of the two long halls, on three floors. Written for the north. */
function halls(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.box('concreteDark', [-20, 20], [-7, -0.6], z(-20, -3))
  b.box('concreteFloor', [-20, 20], [-0.6, 0], z(-20, -3))
  b.box('concreteFloor', [-20, 20], [4.5, 5], z(-20, -11.5))
  b.box('concreteDark', [-20, 20], [14, 20], z(-20, -11.5))

  // Third floor, reached from the second one.
  b.box('grate', x(-4, 12), [9.6, 10], z(-20, -11.5))
  b.decor('paintedSteel', x(-4.12, -4), [9.3, 10.03], z(-20, -11.5))
  b.slope('stairs', 'concrete', x(12, 20), [5, 10], z(-20, -16.5), facing(s, '-x'), 20)
  for (const at of [-3.6, 4, 11.6]) b.box('steel', x(at - 0.17, at + 0.17), [5, 9.6], z(-12.1, -11.76))

  for (const at of [-14, -3, 3, 14]) {
    b.column('concrete', [s * at, s * -15.8], [0, 4.5], 0.5)
    b.column('hazard', [s * at, s * -15.8], [0.9, 1.4], 0.53, 8, true)
  }
  b.container(x(7, 12.4), [0, 2.6], z(-19.8, -17.4))
  b.box('rust', x(-13.6, -11.4), [0, 1.3], z(-19.6, -17.6))
  b.column('steel', [s * -12.5, s * -18.6], [1.3, 2], 0.6, 12, true)
  b.pipe('rust', 0.2, [s * -12.5, 2, s * -18.6], [s * -12.5, 4, s * -18.6], [s * 6, 4, s * -18.6])

  // Control desk under its monitors.
  b.box('steel', x(-9.6, -5.1), [5, 5.9], z(-20, -19.2))
  b.decor('paintedSteel', x(-9.6, -5.1), [5.9, 5.97], z(-20, -19.1))
  for (const at of [-8.3, -6.4]) b.decor('concreteDark', x(at - 0.85, at + 0.85), [6.4, 7.6], z(-20, -19.93))
  for (let i = 0; i < 6; i++) {
    const at = -9.2 + i * 0.7
    b.decor(i % 3 ? 'glowOrange' : 'glowRed', x(at, at + 0.12), [5.97, 5.99], z(-19.4, -19.33))
  }
  b.lights.push({ position: [s * -7.3, 7, s * -19.2], color: LIGHT_COLD, intensity: 6, range: 8 })

  for (const at of [-16, -10, 10, 16]) b.box('concreteDark', x(at - 0.4, at + 0.4), [12.6, 14], z(-20, -11.5))
  b.pipe('steel', 0.3, [s * -19.4, 12, s * -19.4], [s * 19.4, 12, s * -19.4])
  b.pipe('rust', 0.2, [s * -19.4, 11.4, s * -19.6], [s * 19.4, 11.4, s * -19.6])
  b.cabinet('z', s * -20, s, s * -17, 0)
  b.cabinet('z', s * -20, s, s * 15.4, 0)
  b.decor('corrugated', x(-19.9, 19.9), [0, 3], z(-20, -19.95))

  b.tube('x', [s * -11, 13.7, s * -15.8], 7, LIGHT_NEUTRAL, 85, 20, 'glowWhite')
  b.tube('x', [s * 9, 13.7, s * -15.8], 7, LIGHT_NEUTRAL, 80, 20, 'glowWhite')
  b.tube('x', [s * 3, 9.35, s * -14], 4, LIGHT_NEUTRAL, 16, 12, 'glowWhite')
  b.tube('x', [s * -9, 4.2, s * -15.8], 4, LIGHT_NEUTRAL, 20, 14, 'glowWhite')
  b.tube('x', [s * 9, 4.2, s * -15.8], 4, LIGHT_NEUTRAL, 20, 14, 'glowWhite')
  b.lamp([s * -18.4, 3.4, s * -20], [0, s], LIGHT_RED, 7, 10, 'glowRed')
}

/** Space beside the silo, open up to the ceiling: stairs and the way down to the trench. For the west. */
function shaft(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.box('concreteDark', x(-20, -11.5), [14, 20], [-11.5, 11.5])
  b.box('concreteDark', x(-20, -17), [-7, -0.6], [-3, 3])
  b.box('concreteFloor', x(-20, -17), [-0.6, 0], [-3, 3])
  b.slope('ramp', 'concrete', x(-17, -11), [-4, 0], [-3, 3], facing(s, '-x'))

  b.slope('stairs', 'concrete', x(-20, -16.5), [0, 5], z(-11.5, -3), facing(s, '-z'), 20)
  b.box('grate', x(-16.5, -11.5), [4.65, 5], z(-11.5, -4.5))
  b.decor('paintedSteel', x(-16.5, -11.5), [4.4, 5.03], z(-4.5, -4.38))
  b.decor('paintedSteel', x(-16.62, -16.5), [4.4, 5.03], z(-11.5, -4.5))
  b.box('steel', x(-16.5, -16.16), [0, 4.65], z(-4.9, -4.56))
  b.box('steel', x(-12, -11.66), [0, 4.65], z(-4.9, -4.56))

  b.decor('hazard', x(-17, -11.5), [0, 0.012], [-3.35, -3])
  b.decor('hazard', x(-17, -11.5), [0, 0.012], [3, 3.35])
  b.fanHousing('x', s * 5, 9, s * -20, s, 1.8)
  b.pipe('paintedSteel', 0.34, [s * -19.4, 12.6, -11.2], [s * -19.4, 12.6, 11.2])
  b.pipe('steel', 0.25, [s * -12, 8.8, -11.2], [s * -12, 8.8, 11.2])
  b.cabinet('x', s * -20, s, s * 6.4, 0)

  b.tube('z', [s * -15.6, 13.7, 0], 9, LIGHT_COLD, 100, 20, 'glowCold')
  b.lamp([s * -20, 3.2, s * 9], [s, 0], LIGHT_NEUTRAL, 9, 12, 'glowWhite')
  b.lamp([s * -14, 4.1, s * -11.5], [0, s], LIGHT_RED, 6, 9, 'glowRed')
}

/** The main room: its walls, the balcony around it and the bridges to the rocket. For the north and west. */
function silo(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.wall(
    'concrete',
    'x',
    z(-11.5, -10),
    [-11.5, 11.5],
    [0, 18],
    [
      { along: x(-8.5, -4.5), y: [0, 3.6] },
      { along: x(5, 8), y: [5, 8.4] },
      { along: [-2, 2], y: [10, 13.4] },
    ],
  )
  b.wall(
    'concrete',
    'z',
    x(-11.5, -10),
    [-10, 10],
    [0, 18],
    [
      { along: z(4.5, 8.5), y: [0, 3.6] },
      { along: z(-8, -5), y: [5, 8.4] },
    ],
  )

  const deck = [4.65, 5] as const
  b.box('grate', [-10, 10], deck, z(-10, -7.5))
  b.box('grate', x(-10, -7.5), deck, [-7.5, 7.5])
  b.decor('paintedSteel', [-7.5, 7.5], [4.4, 5.03], z(-7.5, -7.38))
  b.decor('paintedSteel', x(-7.5, -7.38), [4.4, 5.03], [-7.5, 7.5])
  for (const at of [-6, 0, 6]) {
    b.decor('concreteDark', [at - 0.3, at + 0.3], [4, 4.65], z(-10, -8))
    b.decor('concreteDark', x(-10, -8), [4, 4.65], [at - 0.3, at + 0.3])
  }

  b.box('grate', [-1.6, 1.6], [9.65, 10], z(-10, -3.88))
  for (const side of [-1.7, 1.6]) {
    b.decor('paintedSteel', [side, side + 0.1], [9.4, 10.03], z(-10, -3.88))
    b.cylinder('steel', [side + 0.05, 10, s * -7], [side + 0.05, 18, s * -7], 0.05, 6, true)
  }

  // Ribs and frames give the shaft its scale.
  for (const at of [-9, -4.2, 4.2, 9]) {
    b.box('concreteDark', [at - 0.4, at + 0.4], [8.8, 18], z(-10, -9.4))
    b.box('concreteDark', x(-10, -9.4), [8.8, 18], [at - 0.4, at + 0.4])
  }
  for (const y of [11.6, 15.6]) b.decor('steel', x(-9.45, -9.3), [y, y + 0.35], [-9.3, 9.3])
  b.pipe('rust', 0.28, [s * -9.6, 0, s * -9.6], [s * -9.6, 4.6, s * -9.6])

  b.tube('z', [s * -6.6, 17.4, 0], 12, LIGHT_COLD, 250, 30, 'glowCold')
  b.lamp([s * 2, 3.9, s * -10], [0, s], LIGHT_NEUTRAL, 10, 12, 'glowWhite')
  b.lamp([s * -10, 3.9, 0], [s, 0], LIGHT_NEUTRAL, 10, 12, 'glowWhite')
  b.lamp([s * -10, 8, s * 6], [s, 0], LIGHT_RED, 8, 11, 'glowRed')
}

/** Channel for the flames, running below the silo from one shaft to the other. For the west. */
function trench(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  b.box('concreteFloor', x(-11, -7), [-0.6, 0], [-3, 3])
  b.decor('hazard', x(-7, -3), [0, 0.012], range(s * -3.35, s * -3))
  b.decor('hazard', x(-7, -3), [0, 0.012], range(s * 3, s * 3.35))
  b.decor('hazard', x(-7.35, -7), [0, 0.012], [-3.35, 3.35])
  for (const at of [-10.6, -7.4]) {
    b.decor('steel', x(at - 0.2, at + 0.2), [-4, -0.9], [2.75, 3])
    b.decor('steel', x(at - 0.2, at + 0.2), [-4, -0.9], [-3, -2.75])
    b.decor('steel', x(at - 0.2, at + 0.2), [-0.9, -0.6], [-3, 3])
  }
  b.pipe('steel', 0.2, [s * -10.8, -1.2, s * 2.6], [s * -7.2, -1.2, s * 2.6])
  b.tube('x', [s * -9, -0.95, 0], 2.4, LIGHT_ORANGE, 11, 11, 'glowOrange')
  b.lamp([s * -4.6, -1.8, s * -3], [0, s], LIGHT_RED, 7, 10, 'glowRed')
}

/** The landmark: a tiled rocket hanging in its launch table, seen from every floor. */
function rocket(): void {
  const center = [0, 0] as const
  b.ring('grate', center, 1.7, 3.2, [-0.5, 0], 8)
  b.ring('hazard', center, 2.9, 3.15, [0, 0.012], 8, true)
  b.column('rust', center, [-0.9, 0.5], 1.05, 20)
  b.column('glowOrange', center, [-0.93, -0.9], 0.85, 20, true)
  b.column('steel', center, [0.5, 1.4], 1.5, 20)
  b.column('tile', center, [1.4, 8.6], 1.9, 24)
  b.column('steel', center, [8.6, 9.2], 2, 24)
  b.column('tile', center, [9.2, 14], 1.6, 24)
  b.column('steel', center, [14, 14.3], 1.65, 24)
  b.column('tile', center, [14.3, 15.4], 1.25, 24)
  b.column('tile', center, [15.4, 16.2], 0.8, 20)
  b.column('hazard', center, [16.2, 16.9], 0.3, 12)
  for (const y of [2.6, 7.4]) b.column('hazard', center, [y, y + 0.4], 1.93, 24, true)
  b.column('glowRed', center, [12.6, 12.68], 1.63, 24, true)

  // Clamps of the launch table, and the platform around the upper stage.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4
    const at = (radius: number, y: number) => [Math.cos(angle) * radius, y, Math.sin(angle) * radius] as const
    b.cylinder('paintedSteel', at(2.8, 0), at(1.6, 2.2), 0.16, 8, true)
    b.cylinder('steel', at(3.9, 10), at(3.9, 18), 0.05, 6, true)
    b.cylinder('steel', at(1.9, 8.4), at(3.9, 9.65), 0.1, 8, true)
    b.lights.push({ position: at(2.4, 1), color: LIGHT_ORANGE, intensity: 7, range: 9 })
  }
  b.ring('grate', center, 1.55, 4.2, [9.65, 10], 8)
  b.ring('paintedSteel', center, 4.2, 4.32, [9.4, 10.03], 8, true)
  // Umbilical lines.
  b.cylinder('concreteDark', [1.5, 12, 0.4], [9.4, 14.4, 1.4], 0.09, 6, true)
  b.cylinder('concreteDark', [1.5, 11.6, -0.4], [9.4, 13.8, -1.2], 0.07, 6, true)
  b.lights.push({ position: [0, -1.6, 0], color: LIGHT_ORANGE, intensity: 30, range: 15 })
}

function typography(): void {
  b.text('12', [0, 15.7, -9.98], SOUTH, 5.4, 3.4, PAINT_RED)
  b.text('12', [0, 15.7, 9.98], NORTH, 5.4, 3.4, PAINT_RED)
  b.text('SILO', [9.98, 7, 0], WEST, 6, 2.2, PAINT_WHITE)
  b.text('SILO', [-9.98, 7, 0], EAST, 6, 2.2, PAINT_WHITE)
  b.text('NORTH STORE', [0, 7.6, -19.98], SOUTH, 8, 1.3, PAINT_COLD)
  b.text('SOUTH STORE', [0, 7.6, 19.98], NORTH, 8, 1.3, PAINT_ORANGE)
  b.text('WEST SHAFT', [-19.98, 9, -4], EAST, 7, 1.4, PAINT_COLD)
  b.text('EAST SHAFT', [19.98, 9, 4], WEST, 7, 1.4, PAINT_ORANGE)
  b.text('FLAME TRENCH', [-18.6, 0.02, 0], SKY, 4.4, 0.8, PAINT_YELLOW, EAST)
  b.text('FLAME TRENCH', [18.6, 0.02, 1.8], SKY, 3, 0.55, PAINT_YELLOW, WEST)
  b.text('GANTRY', [0, 14, -11.52], NORTH, 2.6, 0.7, PAINT_WHITE)
  b.text('GANTRY', [0, 14, 11.52], SOUTH, 2.6, 0.7, PAINT_WHITE)
  b.text('SILO', [-6.5, 4.05, -11.52], NORTH, 1.7, 0.5, PAINT_WHITE)
  b.text('SILO', [6.5, 4.05, 11.52], SOUTH, 1.7, 0.5, PAINT_WHITE)
  b.text('KEEP CLEAR', [0, 0.02, 4.4], SKY, 3, 0.6, PAINT_RED, NORTH)
  b.text('KEEP CLEAR', [0, 0.02, -4.4], SKY, 3, 0.6, PAINT_RED, SOUTH)
  b.text('SERVICE GATE', [0, 4.15, 18.06], NORTH, 3.6, 0.45, PAINT_COLD)
  b.gate(0, 18.8, LIGHT_COLD)
}
