import type { Vec3Tuple } from '../types/vec3.ts'
import { MapBuilder, quantize } from './builder.ts'
import {
  facing,
  LIGHT_NEUTRAL,
  LIGHT_ORANGE,
  LIGHT_RED,
  PAINT_COLD,
  PAINT_ORANGE,
  PAINT_RED,
  PAINT_WHITE,
  PAINT_YELLOW,
  range,
  SIDES,
  SKY,
  type Side,
} from './palette.ts'
import type { MapDefinition, MaterialId, SpawnPoint } from './types.ts'

/*
 * CISTERN 26 — round underground reservoir, drained. Made for duels.
 * Layout and intentions: docs/MAP_DESIGN.md.
 *
 * Everything is a circle around the PUMP, cut in 24 sectors of 15 degrees: sector 0 is east, 6 south, 12 west,
 * 18 north. Floors: BASIN y=-4, ground y=0, balcony and upper gallery y=5. The same after half a turn, except the
 * items. Run `pnpm bake` after any change.
 */

const SECTORS = 24
const WATER = '#8fd6c6'
const b = new MapBuilder()

/** Place at a distance from the middle, `degrees` from the east toward the south. */
const at = (radius: number, degrees: number, y: number): Vec3Tuple => {
  const angle = (degrees * Math.PI) / 180
  return [Math.cos(angle) * radius, y, Math.sin(angle) * radius]
}
/** Standing in a corridor, looking along it. */
const along = (radius: number, degrees: number, y: number, way: 1 | -1): SpawnPoint => {
  const angle = (degrees * Math.PI) / 180
  // Zero faces north: forward is (-sin, -cos).
  const yaw = Math.atan2(Math.sin(angle) * way, -Math.cos(angle) * way)
  return { position: at(radius, degrees, y + 0.02), yaw: Math.round((yaw * 180) / Math.PI) }
}

/** The passages of the wall between the hall and the galleries. */
const DOORS = [3, 6, 9, 15, 18, 21]
const WINDOWS = [4, 6, 8, 11, 16, 18, 20, 23]
/** Sectors where stairs come up through the floor of the upper gallery. */
const STAIRWELLS = [23, 0, 1, 11, 12, 13]

shell()
hall()
galleries()
for (const side of SIDES) stairs(side)
typography()

export const CISTERN_26: MapDefinition = quantize<MapDefinition>({
  id: 'cistern-26',
  name: 'CISTERN 26',
  bounds: { min: [-20, -6, -20], max: [20, 14, 20] },
  brushes: b.brushes,
  decals: b.decals,
  bakedLights: b.lights,
  dynamicLights: [
    { position: [0, -2, 6.4], color: WATER, intensity: 14, range: 12, animation: 'pulse' },
    { position: at(17.4, 135, 3.6), color: LIGHT_NEUTRAL, intensity: 10, range: 10, animation: 'flicker' },
  ],
  effects: [
    { type: 'fan', position: [0, 13.6, 0], axis: 'y', radius: 4.2, speed: 0.8 },
    { type: 'steam', position: at(7.4, 60, -4), height: 4, radius: 1 },
    { type: 'steam', position: at(7.4, 240, -4), height: 4, radius: 1 },
    { type: 'shaft', from: [5.5, 13.4, 3], to: [7.4, -3.8, 4.4], radius: [0.9, 2.6], color: WATER },
    { type: 'shaft', from: [-5.5, 13.4, -3], to: [-7.4, -3.8, -4.4], radius: [0.9, 2.6], color: WATER },
    { type: 'beacon', position: [0, 9.4, 0] },
  ],
  ambience: [
    { sound: 'pump', position: [0, 0, 0], volume: 0.9 },
    { sound: 'fan', position: [0, 13, 0], volume: 0.5 },
    { sound: 'buzz', position: at(17.4, 135, 3.6), volume: 0.5 },
    { sound: 'steam', position: at(7.4, 60, -3), volume: 0.4 },
    { sound: 'steam', position: at(7.4, 240, -3), volume: 0.4 },
  ],
  spawns: [
    along(17.3, 40, 0, 1),
    along(17.3, 105, 0, -1),
    along(17.3, 140, 0, 1),
    along(17.3, 220, 0, 1),
    along(17.3, 285, 0, -1),
    along(17.3, 320, 0, 1),
    along(18, 62, 5, 1),
    along(18, 118, 5, -1),
    along(18, 242, 5, 1),
    along(18, 298, 5, -1),
  ],
  jumpPads: [
    { id: 'basin-lift', position: at(7.35, 225, -4), radius: 1, target: at(12.4, 225, 5), apex: 2 },
    { id: 'basin-lift-turned', position: at(7.35, 45, -4), radius: 1, target: at(12.4, 45, 5), apex: 2 },
  ],
  teleporters: [],
  killVolumes: [],
  items: [
    // Under the pump and above it: the drop is quick, the way back is not.
    { item: 'overcharge', position: [3.3, 5, 0] },
    { item: 'armorHeavy', position: [0, -4, 5] },
    { item: 'armorLight', position: at(17.6, 270, 5) },
    { item: 'armorLight', position: at(17.4, 60, 0) },
    { item: 'demolisher', position: at(17.4, 90, 0) },
    { item: 'breacher', position: at(17.4, 270, 0) },
    { item: 'lancer', position: at(17.6, 90, 5) },
    { item: 'foundry', position: at(17.6, 210, 5) },
    { item: 'arc9', position: [0, -4, -6] },
    { item: 'healthLarge', position: at(12, 180, 0) },
    { item: 'healthMedium', position: at(12, 0, 0) },
    { item: 'healthMedium', position: at(17.4, 240, 0) },
    { item: 'healthMedium', position: at(17.6, 45, 5) },
    { item: 'healthMedium', position: at(17.4, 120, 0) },
    { item: 'armorShard', position: [0, 4.99, 7] },
    { item: 'armorShard', position: [0, 4.99, 9] },
    { item: 'armorShard', position: [0, 4.99, -7] },
    { item: 'armorShard', position: [0, 4.99, -9] },
    { item: 'healthSmall', position: at(12.4, 105, 5) },
    { item: 'healthSmall', position: at(12.4, 120, 5) },
    { item: 'healthSmall', position: at(12.4, 285, 5) },
    { item: 'healthSmall', position: at(12.4, 300, 5) },
    { item: 'riveterAmmo', position: at(11.8, 45, 0) },
    { item: 'demolisherAmmo', position: at(12.4, 0, 5) },
    { item: 'lancerAmmo', position: at(17.4, 300, 0) },
    { item: 'breacherAmmo', position: at(17.6, 135, 5) },
    { item: 'arc9Ammo', position: at(12.4, 180, 5) },
    { item: 'foundryAmmo', position: at(11.8, 225, 0) },
  ],
  targets: [
    { position: [-4, 0, 11.4], moveTo: [4, 0, 11.4], period: 5, health: 100 },
    { position: at(11.9, 200, 0), health: 100 },
    { position: at(17.4, 250, 5), health: 100 },
    { position: at(12.4, 330, 5), health: 100 },
    { position: [-3, -4, 6], moveTo: [3, -4, 6.6], period: 5, health: 100 },
    { position: [-2.6, 5, 2.6], health: 100 },
  ],
  areas: [
    { name: 'BASIN', volume: { min: [-10, -6, -10], max: [10, -0.5, 10] } },
    { name: 'PUMP', volume: { min: [-5, 4.4, -5], max: [5, 14, 5] } },
    { name: 'BALCONY', volume: { min: [-9.6, 4.4, -9.6], max: [9.6, 14, 9.6] } },
    { name: 'RESERVOIR', volume: { min: [-9.6, -1, -9.6], max: [9.6, 4.4, 9.6] } },
    { name: 'UPPER GALLERY', volume: { min: [-20, 4.4, -20], max: [20, 14, 20] } },
    { name: 'GALLERY', volume: { min: [-20, -1, -20], max: [20, 4.4, 20] } },
  ],
  reflections: [7, 2, 7],
  rooms: [
    { id: 'cistern-26', volumes: [{ min: [-22, -6, -22], max: [22, 15, 22] }], reflections: [7, 2, 7] },
  ],
  menuCamera: [0, 45, 90, 135, 180, 225, 270, 315].map((degrees, i) => ({
    position: at(i % 2 === 0 ? 9.4 : 8.6, degrees, i % 2 === 0 ? 8.4 : 7.2),
    target: at(3, degrees + 150, 0.5),
  })),
})

/** Ring between two radii, for some sectors only. */
function arc(
  material: MaterialId,
  inner: number,
  outer: number,
  y: readonly [number, number],
  has: (sector: number) => boolean = () => true,
  isDecorative = false,
): void {
  const corner = (radius: number, i: number) => {
    const [x, , z] = at(radius, (i * 360) / SECTORS, 0)
    return [x, z] as const
  }
  for (let i = 0; i < SECTORS; i++)
    if (has(i))
      b.prism(
        material,
        [corner(inner, i - 0.5), corner(outer, i - 0.5), corner(outer, i + 0.5), corner(inner, i + 0.5)],
        y,
        isDecorative,
      )
}

function disc(material: MaterialId, radius: number, y: readonly [number, number]): void {
  const points = Array.from({ length: SECTORS }, (_, i) => {
    const [x, , z] = at(radius, ((i + 0.5) * 360) / SECTORS, 0)
    return [x, z] as const
  })
  b.prism(material, points, y)
}

function shell(): void {
  arc('concrete', 20, 22, [-7, 16])
  arc('concreteDark', 10, 20, [-7, -0.6])
  arc('concreteFloor', 10, 20, [-0.6, 0])
  disc('tile', 10.2, [-7, -4])
  arc('concreteDark', 13.5, 20, [10, 16])
  disc('concreteDark', 14, [14, 16])
  // Lines left by the water.
  for (const y of [-1.4, -2.3]) arc('rust', 9.94, 10, [y, y + 0.12], undefined, true)
  arc('hazard', 10, 10.35, [0, 0.012], (i) => i % 12 !== 0, true)
}

function hall(): void {
  // The pump, its platform and its two bridges.
  b.column('concrete', [0, 0], [-4, 4.5], 2.4, SECTORS)
  for (const y of [-3.2, -0.4, 3.4]) b.column('rust', [0, 0], [y, y + 0.5], 2.52, SECTORS, true)
  disc('concreteFloor', 4.8, [4.5, 5])
  arc('hazard', 4.72, 4.84, [4.44, 5.012], undefined, true)
  b.column('steel', [0, 0], [5, 9.4], 1.2, 16)
  b.column('paintedSteel', [0, 0], [6, 6.6], 1.3, 16, true)
  b.column('glowCold', [0, 0], [7.4, 7.6], 1.24, 16, true)
  for (const degrees of [30, 90, 150, 210, 270, 330]) {
    const [x, , z] = at(2.9, degrees, 0)
    b.cylinder('steel', [x, -4, z], [x, 4.5, z], 0.22, 10, true)
    const [fx, , fz] = at(4.3, degrees, 0)
    b.cylinder('steel', [x * 0.85, 2.6, z * 0.85], [fx, 4.5, fz], 0.14, 8, true)
  }
  b.lights.push({ position: [0, 7.5, 2.4], color: WATER, intensity: 26, range: 14 })
  b.lights.push({ position: [0, 7.5, -2.4], color: WATER, intensity: 26, range: 14 })

  for (const s of SIDES) {
    const z = (a: number, c: number) => range(s * a, s * c)
    b.box('grate', [-1.2, 1.2], [4.6, 4.99], z(4.7, 11.25))
    for (const x of [-1.32, 1.2]) b.decor('paintedSteel', [x, x + 0.12], [4.4, 5.03], z(4.8, 11.2))
    b.slope('ramp', 'concrete', z(3.4, 9.92), [-4, 0], [-1.3, 1.3], facing(s, '+x'))
    for (const side of [-1.3, 1.06]) b.decor('hazard', z(9.2, 9.9), [-0.2, 0.02], [side, side + 0.24])
    // Mouths of the pipes that filled the basin.
    for (const degrees of [75, 105]) {
      const [x, , pz] = at(9.95, degrees * s, 0)
      const [ox, , oz] = at(9.1, degrees * s, 0)
      b.cylinder('rust', [x, -2.6, pz], [ox, -2.6, oz], 0.8, 16, true)
      const [dx, , dz] = at(9.07, degrees * s, 0)
      b.cylinder('concreteDark', [ox, -2.6, oz], [dx, -2.6, dz], 0.64, 16, true)
    }
    for (const degrees of [45, 135]) {
      const from = at(8.6, degrees * s - 18, 13.4)
      const to = at(8.6, degrees * s + 18, 13.4)
      b.cylinder('glowCold', from, to, 0.12, 8, true)
      b.lights.push({
        position: [from[0], 13.1, from[2]],
        to: [to[0], 13.1, to[2]],
        color: WATER,
        intensity: 120,
        range: 24,
      })
    }
    b.lights.push({ position: at(6.4, 90 * s, -2.2), color: WATER, intensity: 16, range: 11 })
  }

  // Wall around the hall, with its passages, then the balcony.
  arc('concrete', 13.5, 14.5, [0, 4.5], (i) => !DOORS.includes(i))
  arc('concrete', 13.5, 14.5, [3.5, 4.5], (i) => DOORS.includes(i))
  arc('hazard', 13.4, 14.6, [3.44, 3.8], (i) => DOORS.includes(i), true)
  arc('concrete', 13.5, 14.5, [4.5, 5])
  arc('concrete', 13.5, 14.5, [5, 10], (i) => !WINDOWS.includes(i))
  arc('concrete', 13.5, 14.5, [8.4, 10], (i) => WINDOWS.includes(i))
  arc('steel', 13.4, 14.6, [8.34, 8.7], (i) => WINDOWS.includes(i), true)
  arc('grate', 11.3, 13.5, [4.6, 5])
  arc('paintedSteel', 11.2, 11.32, [4.4, 5.03], (i) => i % 12 !== 6, true)
  for (let i = 0; i < SECTORS; i += 2) {
    const [x, , z] = at(13.5, ((i + 0.5) * 360) / SECTORS, 0)
    const [ex, , ez] = at(11.5, ((i + 0.5) * 360) / SECTORS, 0)
    b.cylinder('steel', [x, 3.2, z], [ex, 4.6, ez], 0.1, 6, true)
  }
  for (const degrees of [22.5, 157.5, 202.5, 337.5]) {
    const [x, , z] = at(11.4, degrees, 0)
    b.lights.push({ position: [x, 3.6, z], color: LIGHT_NEUTRAL, intensity: 15, range: 12 })
    b.cylinder('glowWhite', at(12.4, degrees - 4, 4.5), at(12.4, degrees + 4, 4.5), 0.1, 8, true)
  }
}

/** The two floors behind the wall. */
function galleries(): void {
  arc('concreteFloor', 14.5, 16.2, [4.5, 5])
  arc('concreteFloor', 16.2, 20, [4.5, 5], (i) => !STAIRWELLS.includes(i))
  for (let i = 0; i < SECTORS; i += 3) {
    const [x, , z] = at(19.6, ((i + 1.5) * 360) / SECTORS, 0)
    b.column('concreteDark', [x, z], [0, 4.5], 0.6, 8)
    b.column('concreteDark', [x, z], [5, 10], 0.6, 8)
  }
  arc('steel', 19.7, 20, [2.9, 3.2], undefined, true)
  arc('rust', 19.62, 20, [8.6, 9], undefined, true)
  // Filters standing in the way, on the ground.
  for (const degrees of [75, 255]) {
    const [x, , z] = at(17.2, degrees, 0)
    b.column('paintedSteel', [x, z], [0, 2.6], 1, 14)
    b.column('steel', [x, z], [2.6, 2.9], 1.1, 14, true)
    b.column('hazard', [x, z], [0.9, 1.3], 1.03, 14, true)
    b.cylinder('steel', [x, 2.9, z], [x, 4.5, z], 0.24, 8, true)
  }
  for (const degrees of [75, 255]) {
    const [x, , z] = at(17.8, degrees, 0)
    b.box('rust', [x - 0.8, x + 0.8], [5, 6.3], [z - 0.8, z + 0.8])
  }
  for (const [degrees, color, glow] of [
    [30, LIGHT_NEUTRAL, 'glowWhite'],
    [60, LIGHT_ORANGE, 'glowOrange'],
    [90, LIGHT_NEUTRAL, 'glowWhite'],
    [120, LIGHT_ORANGE, 'glowOrange'],
    [150, LIGHT_NEUTRAL, 'glowWhite'],
  ] as const)
    for (const turn of [0, 180])
      for (const [y, strength] of [
        [4.4, 17],
        [9.8, 24],
      ] as const) {
        const from = at(16.4, degrees + turn - 4, y)
        const to = at(16.4, degrees + turn + 4, y)
        b.cylinder(y > 5 ? 'glowCold' : glow, from, to, 0.1, 8, true)
        b.lights.push({
          position: [from[0], y - 0.3, from[2]],
          to: [to[0], y - 0.3, to[2]],
          color: y > 5 ? WATER : color,
          intensity: strength,
          range: 13,
        })
      }
}

/** Along the outer wall, through the floor of the upper gallery. For the east. */
function stairs(s: Side): void {
  const x = (a: number, c: number) => range(s * a, s * c)
  const z = x
  b.slope('stairs', 'concrete', x(16.3, 19.2), [0, 5], z(-6, 6), facing(s, '-z'), 20)
  b.box('concreteFloor', x(16.2, 19.6), [4.5, 4.99], z(-8.4, -6))
  b.decor('hazard', x(16.3, 19.2), [5, 5.012], z(-6.4, -6.1))
  b.lamp([s * 19.75, 7.6, 0], [-s, 0], LIGHT_RED, 26, 15, 'glowRed')
  b.lamp([s * 14.45, 2.6, s * 2], [s, 0], LIGHT_RED, 14, 11, 'glowRed')
}

function typography(): void {
  // On the flat side of a sector, which is closer to the middle than its corners.
  const flat = Math.cos(Math.PI / SECTORS)
  const write = (
    text: string,
    radius: number,
    degrees: number,
    y: number,
    size: [number, number],
    color: string,
    way = -1,
  ) => {
    const [x, , z] = at(1, degrees, 0)
    b.text(text, at(radius * flat + way * 0.02, degrees, y), [x * way, 0, z * way], ...size, color)
  }
  for (const [degrees, other] of [
    [270, 0],
    [90, 180],
  ] as const) {
    write('CISTERN', 13.5, degrees, 11.6, [3.4, 1.3], PAINT_WHITE)
    write('26', 13.5, degrees + 45, 11.9, [2.8, 2.4], PAINT_ORANGE)
    write('MAX LEVEL', 10, degrees, -0.9, [2.4, 0.5], PAINT_YELLOW)
    write('PUMP', 2.4, other, 2.4, [0.6, 0.36], PAINT_WHITE, 1)
    write('BALCONY', 20, degrees + 15, 7, [3.6, 0.9], PAINT_COLD)
    write('NO SWIMMING', 20, degrees + 15, 1.8, [4, 0.6], PAINT_RED)
  }
  b.text('DEPTH 6 M', [0, -3.98, 7.6], SKY, 3, 0.7, PAINT_WHITE, [0, 0, -1])
}
