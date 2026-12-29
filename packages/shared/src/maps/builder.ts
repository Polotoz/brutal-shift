import type { Vec3Tuple } from '../types/vec3.ts'
import { range } from './palette.ts'
import type { AscentDirection, BakedLight, Brush, MaterialId, TextDecal } from './types.ts'

/**
 * Rounds every number to 0.1 mm. Trigonometry differs in the last bits between JavaScript engines,
 * and the baked lightmap requires all of them to produce the same geometry.
 */
export const quantize = <T>(data: T): T =>
  JSON.parse(
    JSON.stringify(data, (_, value: unknown) =>
      typeof value === 'number' ? Math.round(value * 1e4) / 1e4 : value,
    ),
  ) as T

type Range = readonly [number, number]
type Point2 = readonly [number, number]

/** A rectangular hole in a wall: extent along the wall, then vertical extent. */
export interface Opening {
  along: Range
  y: Range
}

/** Authoring helpers. They only append plain data, so the resulting map stays serializable. */
export class MapBuilder {
  readonly brushes: Brush[] = []
  readonly decals: TextDecal[] = []
  readonly lights: BakedLight[] = []

  box(material: MaterialId, x: Range, y: Range, z: Range): void {
    this.brushes.push({ type: 'box', min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]], material })
  }

  /** Rendered, never collides. */
  decor(material: MaterialId, x: Range, y: Range, z: Range): void {
    this.brushes.push({
      type: 'box',
      min: [x[0], y[0], z[0]],
      max: [x[1], y[1], z[1]],
      material,
      decorative: true,
    })
  }

  slope(
    type: 'ramp' | 'stairs',
    material: MaterialId,
    x: Range,
    y: Range,
    z: Range,
    up: AscentDirection,
    steps = 24,
  ): void {
    const bounds = { min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]], up, material } as const
    this.brushes.push(type === 'ramp' ? { type, ...bounds } : { type, ...bounds, steps })
  }

  prism(material: MaterialId, points: readonly Point2[], y: Range, decorative = false): void {
    this.brushes.push({
      type: 'prism',
      points,
      y0: y[0],
      y1: y[1],
      material,
      ...(decorative && { decorative }),
    })
  }

  cylinder(
    material: MaterialId,
    from: Vec3Tuple,
    to: Vec3Tuple,
    radius: number,
    segments = 12,
    decorative = false,
  ): void {
    this.brushes.push({
      type: 'cylinder',
      from,
      to,
      radius,
      segments,
      material,
      ...(decorative && { decorative }),
    })
  }

  /** Vertical cylinder. */
  column(
    material: MaterialId,
    [x, z]: Point2,
    y: Range,
    radius: number,
    segments = 8,
    decorative = false,
  ): void {
    this.cylinder(material, [x, y[0], z], [x, y[1], z], radius, segments, decorative)
  }

  /** Decorative pipe run with a flange at every joint. */
  pipe(material: MaterialId, radius: number, ...points: Vec3Tuple[]): void {
    points.slice(1).forEach((to, i) => {
      const from = points[i]!
      this.cylinder(material, from, to, radius, 10, true)
      const size = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])
      const at = (d: number): Vec3Tuple => [
        from[0] + ((to[0] - from[0]) * d) / size,
        from[1] + ((to[1] - from[1]) * d) / size,
        from[2] + ((to[2] - from[2]) * d) / size,
      ]
      this.cylinder('steel', at(-radius), at(radius * 1.2), radius * 1.35, 10, true)
      this.cylinder('steel', at(size - radius * 1.2), at(size + radius), radius * 1.35, 10, true)
    })
  }

  /** Wall spanning a rectangle, with rectangular openings and steel door frames around them. */
  wall(
    material: MaterialId,
    axis: 'x' | 'z',
    thickness: Range,
    along: Range,
    y: Range,
    openings: Opening[],
  ): void {
    const place = (a: Range, h: Range) =>
      axis === 'x' ? this.box(material, a, h, thickness) : this.box(material, thickness, h, a)
    const cuts = [...new Set([...along, ...openings.flatMap((o) => o.along)])].sort((a, b) => a - b)
    cuts.slice(1).forEach((end, i) => {
      const start = cuts[i]!
      const holes = openings
        .filter((o) => o.along[0] < end && o.along[1] > start)
        .sort((a, b) => a.y[0] - b.y[0])
      let bottom = y[0]
      for (const hole of holes) {
        if (hole.y[0] > bottom) place([start, end], [bottom, hole.y[0]])
        bottom = hole.y[1]
      }
      if (bottom < y[1]) place([start, end], [bottom, y[1]])
    })
    for (const opening of openings) this.doorFrame(axis, thickness, opening)
  }

  private doorFrame(axis: 'x' | 'z', [t0, t1]: Range, { along: [a0, a1], y: [y0, y1] }: Opening): void {
    const depth: Range = [t0 - 0.12, t1 + 0.12]
    const place = (material: MaterialId, a: Range, h: Range) =>
      axis === 'x' ? this.decor(material, a, h, depth) : this.decor(material, depth, h, a)
    place('steel', [a0 - 0.35, a0 + 0.06], [y0, y1])
    place('steel', [a1 - 0.06, a1 + 0.35], [y0, y1])
    place('hazard', [a0 - 0.35, a1 + 0.35], [y1 - 0.06, y1 + 0.4])
  }

  /** Ring of `sides` convex blocks between two radii. */
  ring(
    material: MaterialId,
    [cx, cz]: Point2,
    inner: number,
    outer: number,
    y: Range,
    sides: number,
    decorative = false,
  ): void {
    const point = (radius: number, i: number): Point2 => {
      const angle = ((i + 0.5) / sides) * Math.PI * 2
      return [cx + Math.cos(angle) * radius, cz + Math.sin(angle) * radius]
    }
    for (let i = 0; i < sides; i++) {
      this.prism(
        material,
        [point(inner, i), point(outer, i), point(outer, i + 1), point(inner, i + 1)],
        y,
        decorative,
      )
    }
  }

  /** Slab with an octagonal hole centered on the origin. */
  slabWithOctagonalHole(material: MaterialId, outer: Range, half: number, cut: number, y: Range): void {
    const [ox, oz] = outer
    this.box(material, [-ox, ox], y, [-oz, -half])
    this.box(material, [-ox, ox], y, [half, oz])
    this.box(material, [-ox, -half], y, [-half, half])
    this.box(material, [half, ox], y, [-half, half])
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner: Point2 = [sx * half, sz * half]
        this.prism(material, [corner, [sx * (half - cut), sz * half], [sx * half, sz * (half - cut)]], y)
      }
    }
  }

  /** Flat painted band around an octagonal hole. */
  octagonalBand(material: MaterialId, half: number, cut: number, width: number, y: Range): void {
    const straight = half - cut
    const hole: Point2[] = [
      [half, -straight],
      [half, straight],
      [straight, half],
      [-straight, half],
      [-half, straight],
      [-half, -straight],
      [-straight, -half],
      [straight, -half],
    ]
    const scale = (half + width) / half
    const grow = ([x, z]: Point2): Point2 => [x * scale, z * scale]
    hole.forEach((a, i) => {
      const b = hole[(i + 1) % hole.length]!
      this.prism(material, [a, b, grow(b), grow(a)], y, true)
    })
  }

  /** Fluorescent fixture hanging at `y`, running along one axis. */
  tube(
    axis: 'x' | 'z',
    center: Vec3Tuple,
    size: number,
    color: string,
    intensity: number,
    range: number,
    glow: MaterialId,
  ): void {
    const [x, y, z] = center
    const half = size / 2
    const place = (material: MaterialId, width: number, h: Range, reach: number) =>
      axis === 'x'
        ? this.decor(material, [x - reach, x + reach], h, [z - width, z + width])
        : this.decor(material, [x - width, x + width], h, [z - reach, z + reach])
    place('steel', 0.3, [y, y + 0.22], half + 0.15)
    place(glow, 0.14, [y - 0.07, y], half)
    const end = (sign: number): Vec3Tuple =>
      axis === 'x' ? [x + half * sign, y - 0.2, z] : [x, y - 0.2, z + half * sign]
    this.lights.push({ position: end(-1), to: end(1), color, intensity, range })
  }

  /** Small caged wall lamp. `normal` points away from the wall. */
  lamp(
    position: Vec3Tuple,
    normal: readonly [number, number],
    color: string,
    intensity: number,
    range: number,
    glow: MaterialId,
  ): void {
    const [x, y, z] = position
    const [nx, nz] = normal
    const across = (n: number, half: number, near: number, far: number): Range =>
      n === 0 ? [-half, half] : n > 0 ? [near, far] : [-far, -near]
    const offset = (base: number, r: Range): Range => [base + r[0], base + r[1]]
    this.decor(
      'steel',
      offset(x, across(nx, 0.32, 0, 0.1)),
      [y - 0.2, y + 0.2],
      offset(z, across(nz, 0.32, 0, 0.1)),
    )
    this.decor(
      glow,
      offset(x, across(nx, 0.24, 0.1, 0.2)),
      [y - 0.12, y + 0.12],
      offset(z, across(nz, 0.24, 0.1, 0.2)),
    )
    this.lights.push({ position: [x + nx * 0.45, y, z + nz * 0.45], color, intensity, range })
  }

  text(
    text: string,
    position: Vec3Tuple,
    normal: Vec3Tuple,
    width: number,
    height: number,
    color: string,
    up: Vec3Tuple = [0, 1, 0],
  ): void {
    this.decals.push({ text, position, normal, up, width, height, color })
  }

  holeBand([x0, x1]: [number, number], [z0, z1]: [number, number]): void {
    const w = 0.35
    const y = [0, 0.012] as const
    this.decor('hazard', [x0 - w, x1 + w], y, [z0 - w, z0])
    this.decor('hazard', [x0 - w, x1 + w], y, [z1, z1 + w])
    this.decor('hazard', [x0 - w, x0], y, [z0, z1])
    this.decor('hazard', [x1, x1 + w], y, [z0, z1])
  }

  /** Square frame around a fan effect. `sign` is the direction the fan faces along its axis. */
  fanHousing(axis: 'x' | 'z', across: number, y: number, wall: number, sign: 1 | -1, radius: number): void {
    const outer = radius + 0.45
    const depth = [Math.min(wall, wall + sign * 0.5), Math.max(wall, wall + sign * 0.5)] as const
    const back = [Math.min(wall, wall + sign * 0.03), Math.max(wall, wall + sign * 0.03)] as const
    const place = (
      material: 'steel' | 'concreteDark',
      a: readonly [number, number],
      h: readonly [number, number],
      d: readonly [number, number],
    ) => (axis === 'z' ? this.decor(material, a, h, d) : this.decor(material, d, h, a))
    place('steel', [across - outer, across + outer], [y + radius, y + outer], depth)
    place('steel', [across - outer, across + outer], [y - outer, y - radius], depth)
    place('steel', [across - outer, across - radius], [y - radius, y + radius], depth)
    place('steel', [across + radius, across + outer], [y - radius, y + radius], depth)
    place('concreteDark', [across - radius, across + radius], [y - radius, y + radius], back)
  }

  container(x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]): void {
    this.box('paintedSteel', x, y, z)
    const alongX = x[1] - x[0] > z[1] - z[0]
    const [start, end] = alongX ? x : z
    // Corrugation ribs on the long sides.
    for (let a = start + 0.3; a < end - 0.2; a += 0.6) {
      if (alongX) this.decor('rust', [a, a + 0.14], [y[0] + 0.15, y[1] - 0.15], [z[0] - 0.05, z[1] + 0.05])
      else this.decor('rust', [x[0] - 0.05, x[1] + 0.05], [y[0] + 0.15, y[1] - 0.15], [a, a + 0.14])
    }
  }

  /** `wall` is the coordinate of the wall along `axis`, `sign` the direction it faces. */
  cabinet(axis: 'x' | 'z', wall: number, sign: 1 | -1, along: number, floor: number): void {
    const place = (
      material: 'steel' | 'paintedSteel' | 'hazard' | 'glowRed',
      a: readonly [number, number],
      y: readonly [number, number],
      out: readonly [number, number],
    ) => {
      const depth = range(wall + sign * out[0], wall + sign * out[1])
      const across = [along + a[0], along + a[1]] as const
      if (axis === 'x') this.decor(material, depth, [floor + y[0], floor + y[1]], across)
      else this.decor(material, across, [floor + y[0], floor + y[1]], depth)
    }
    place('steel', [-0.7, 0.7], [0.3, 2.1], [0, 0.22])
    place('paintedSteel', [-0.62, -0.04], [0.4, 2], [0.22, 0.25])
    place('paintedSteel', [0.04, 0.62], [0.4, 2], [0.22, 0.25])
    place('hazard', [-0.62, 0.62], [0.4, 0.55], [0.25, 0.26])
    place('glowRed', [0.45, 0.52], [1.75, 1.82], [0.25, 0.27])
    for (const at of [-0.4, 0, 0.4]) {
      const point = (y: number): readonly [number, number, number] =>
        axis === 'x'
          ? [wall + sign * 0.09, floor + y, along + at]
          : [along + at, floor + y, wall + sign * 0.09]
      this.cylinder('steel', point(2.1), point(4.4), 0.05, 6, true)
    }
  }

  /** Frame of a teleporter standing on the floor at [x, z], 3.2 m wide, 1.4 m deep. */
  gate(x: number, z: number, light: string): void {
    const depth: Range = [z - 0.7, z + 0.7]
    this.box('concreteDark', [x - 2.6, x - 1.6], [0, 4.4], depth)
    this.box('concreteDark', [x + 1.6, x + 2.6], [0, 4.4], depth)
    this.box('concreteDark', [x - 2.6, x + 2.6], [3.4, 4.4], depth)
    this.decor('hazard', [x - 2.62, x + 2.62], [3.9, 4.1], [z - 0.72, z + 0.72])
    for (const at of [x - 1.6, x + 1.54])
      this.decor('glowCold', [at, at + 0.06], [0.2, 3.3], [z - 0.2, z + 0.2])
    for (const side of [-1, 1])
      this.lights.push({ position: [x, 1.8, z + side * 1.2], color: light, intensity: 14, range: 11 })
  }
}
