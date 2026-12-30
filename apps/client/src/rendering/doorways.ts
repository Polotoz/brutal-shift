import type { MapDefinition, Volume } from '@brutal-shift/shared'
import * as THREE from 'three'

/** Size of the cells in which openings are searched, in meters. Narrower ones may be missed. */
const CELL = 0.25
/** Closer than this, a doorway hides nothing. */
const NEAR = 0.6

interface Doorway {
  rooms: readonly [number, number]
  bounds: THREE.Box3
  corners: THREE.Vector3[]
}

const AXES = [0, 1, 2] as const

/** Tells which modelled rooms can be seen, through the openings that the brushes leave between them. */
export class Doorways {
  readonly doorways: Doorway[] = []
  private readonly volumes: THREE.Box3[][]
  private readonly seen = new Set<number>()
  private readonly projection = new THREE.Matrix4()

  constructor({ rooms = [], brushes }: MapDefinition) {
    this.volumes = rooms.map((room) =>
      room.volumes.map(
        ({ min, max }) => new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)),
      ),
    )
    // Only plain boxes hide something: a shape taken for an opening costs little, the opposite makes a hole.
    const walls = brushes.filter((brush) => brush.type === 'box' && !brush.decorative) as Volume[]
    rooms.forEach((a, i) => {
      rooms.slice(i + 1).forEach((b, j) => {
        for (const from of a.volumes)
          for (const to of b.volumes)
            for (const bounds of openingsBetween(from, to, walls))
              this.doorways.push({ rooms: [i, i + 1 + j], bounds, corners: cornersOf(bounds) })
      })
    })
  }

  /** Numbers of the rooms in sight. All of them from outside. Valid until the next call. */
  visibleFrom(camera: THREE.PerspectiveCamera): ReadonlySet<number> {
    const { seen, volumes } = this
    camera.updateMatrixWorld()
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    seen.clear()
    const screen = new THREE.Box2(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1))
    volumes.forEach((room, i) => {
      if (room.some((volume) => volume.containsPoint(camera.position)))
        this.look(camera.position, i, screen, [i])
    })
    if (seen.size === 0) volumes.forEach((_, i) => seen.add(i))
    return seen
  }

  /** `view`: the part of the screen through which this room is seen. */
  private look(eye: THREE.Vector3, room: number, view: THREE.Box2, path: number[]): void {
    this.seen.add(room)
    for (const { rooms, bounds, corners } of this.doorways) {
      if (!rooms.includes(room)) continue
      const next = rooms[0] === room ? rooms[1] : rooms[0]
      if (path.includes(next)) continue
      const beyond = bounds.distanceToPoint(eye) < NEAR ? view : this.onScreen(corners).intersect(view)
      if (!beyond.isEmpty()) this.look(eye, next, beyond, [...path, next])
    }
  }

  private onScreen(corners: THREE.Vector3[]): THREE.Box2 {
    const result = new THREE.Box2()
    const points = corners.map(({ x, y, z }) => new THREE.Vector4(x, y, z, 1).applyMatrix4(this.projection))
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length]!
      if (a.w > 0) result.expandByPoint(new THREE.Vector2(a.x / a.w, a.y / a.w))
      // This side goes behind the camera: it is cut just in front of it.
      if (a.w > 0 === b.w > 0) return
      const cut = a.clone().lerp(b, (1e-3 - a.w) / (b.w - a.w))
      result.expandByPoint(new THREE.Vector2(cut.x / 1e-3, cut.y / 1e-3))
    })
    return result
  }
}

function openingsBetween(a: Volume, b: Volume, walls: Volume[]): THREE.Box3[] {
  const axis = AXES.find((i) => a.max[i] === b.min[i] || a.min[i] === b.max[i])
  if (axis === undefined) return []
  const [u, v] = AXES.filter((i) => i !== axis) as [0 | 1 | 2, 0 | 1 | 2]
  const plane = a.max[axis] === b.min[axis] ? a.max[axis] : a.min[axis]
  const low = [Math.max(a.min[u], b.min[u]), Math.max(a.min[v], b.min[v])] as const
  const columns = Math.round((Math.min(a.max[u], b.max[u]) - low[0]) / CELL)
  const rows = Math.round((Math.min(a.max[v], b.max[v]) - low[1]) / CELL)
  if (columns <= 0 || rows <= 0) return []

  // Walls may stand on one side only.
  const near = walls.filter(({ min, max }) => min[axis] <= plane && max[axis] >= plane)
  const isOpen = (i: number, j: number): boolean => {
    const x = low[0] + (i + 0.5) * CELL
    const y = low[1] + (j + 0.5) * CELL
    return !near.some(({ min, max }) => min[u] < x && max[u] > x && min[v] < y && max[v] > y)
  }
  const open = new Set<number>()
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) if (isOpen(i, j)) open.add(i * rows + j)

  const found: THREE.Box3[] = []
  for (const start of open) {
    const bounds = new THREE.Box3()
    const queue = [start]
    open.delete(start)
    for (let cell = queue.pop(); cell !== undefined; cell = queue.pop()) {
      const i = Math.floor(cell / rows)
      const j = cell % rows
      // One more cell on each side: the edge of the opening is somewhere in it.
      for (const [di, dj] of [
        [-1, -1],
        [2, 2],
      ] as const) {
        const corner = new THREE.Vector3().setComponent(axis, plane)
        corner.setComponent(u, low[0] + (i + di) * CELL).setComponent(v, low[1] + (j + dj) * CELL)
        bounds.expandByPoint(corner)
      }
      const around = [
        i > 0 && cell - rows,
        i < columns - 1 && cell + rows,
        j > 0 && cell - 1,
        j < rows - 1 && cell + 1,
      ]
      for (const other of around) if (other !== false && open.delete(other)) queue.push(other)
    }
    found.push(bounds)
  }
  return found
}

/** Of a flat box, in turn. */
function cornersOf({ min, max }: THREE.Box3): THREE.Vector3[] {
  const [u, v] = AXES.filter((i) => min.getComponent(i) !== max.getComponent(i)) as [number, number]
  return [
    [min, min],
    [max, min],
    [max, max],
    [min, max],
  ].map(([first, second]) =>
    min.clone().setComponent(u, first!.getComponent(u)).setComponent(v, second!.getComponent(v)),
  )
}
