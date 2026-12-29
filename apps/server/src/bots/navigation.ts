import { readFileSync } from 'node:fs'
import {
  DEFAULT_MOVEMENT,
  fingerprint,
  MAPS,
  type CollisionWorld,
  type MapDefinition,
  type MapId,
  type Vec3,
} from '@brutal-shift/shared'

/** How to go from one node to the next. */
export const LINK = {
  walk: 0,
  /** Run off a ledge. */
  drop: 1,
  jump: 2,
  /** Step on a jump pad or into a teleporter, which does the rest. */
  ride: 3,
} as const
export type LinkKind = (typeof LINK)[keyof typeof LINK]

export interface Link {
  to: number
  kind: LinkKind
  /** Seconds. */
  cost: number
  /** Where to head for: the destination, except for rides. */
  toward: Vec3
}

export interface NavigationNode {
  position: Vec3
  links: Link[]
}

/** What `pnpm bake` writes for each map. */
export interface NavigationFile {
  fingerprint: string
  /** x, y and z of every node, centimeters. */
  nodes: number[]
  /** For every node, 3 numbers per link: destination, kind, cost in milliseconds. Rides add x and z. */
  links: number[][]
}

/** Distance between two neighbors along an axis, meters. */
export const GRID = 1
/** Increase it when the baker changes. */
const VERSION = 2
const CACHED_ROUTES = 200
/** A jump may fail: walking is worth a small detour, seconds. */
const JUMP_PENALTY = 0.4
/** Same thing for a place without floor all around, seconds. */
const EDGE_PENALTY = 0.08
/** Precision with which routes are explored in order, seconds. */
const SLICE = 0.1
/** Floor wanted on each side of a straight line, meters. */
const MARGIN = 0.4
/** Someone this far above or below a node is on another floor. */
const FLOOR_TOLERANCE = 1.2

/** Changes whenever the baked navigation becomes outdated. */
export const navigationFingerprint = (map: MapDefinition): string =>
  fingerprint(
    JSON.stringify([
      VERSION,
      GRID,
      DEFAULT_MOVEMENT,
      map.brushes.filter(({ decorative }) => !decorative),
      map.jumpPads,
      map.teleporters,
      map.killVolumes,
      map.spawns,
    ]),
  )

export const navigationUrl = (id: MapId): URL => new URL(`../../navigation/${id}.json`, import.meta.url)

/** Number of the cell of the grid around a place. */
export const cellKey = (x: number, z: number): number => Math.round(x / GRID) * 4096 + Math.round(z / GRID)

/** Shortest ways from everywhere to one node. */
export interface Route {
  /** Seconds to the destination, Infinity when there is no way. */
  seconds: Float32Array
  /** Index of the link to follow in each node, -1 when there is none. */
  link: Int8Array
}

/** Places of a map where a player can stand, and the ways between them. Shared by every room. */
export class Navigation {
  readonly nodes: readonly NavigationNode[]
  private readonly cells = new Map<number, number[]>()
  /** Links by destination: those of node n are from `first[n]` to `first[n + 1]`. Flat, for speed. */
  private readonly arrivals: { first: Int32Array; from: Int32Array; link: Int8Array; cost: Float32Array }
  private readonly routes = new Map<number, Route>()
  private readonly world: CollisionWorld

  constructor(nodes: readonly NavigationNode[], world: CollisionWorld) {
    this.nodes = nodes
    this.world = world
    this.arrivals = byDestination(nodes)
    nodes.forEach(({ position }, from) => {
      const key = cellKey(position.x, position.z)
      const cell = this.cells.get(key)
      if (cell) cell.push(from)
      else this.cells.set(key, [from])
    })
  }

  static load(id: MapId, world: CollisionWorld): Navigation {
    const file = JSON.parse(readFileSync(navigationUrl(id), 'utf8')) as NavigationFile
    if (file.fingerprint !== navigationFingerprint(MAPS[id]))
      console.warn(`The navigation of ${id} is outdated: bots may get lost. Run pnpm bake.`)
    return new Navigation(parseNavigation(file), world)
  }

  /** The closest node on the same floor that nothing hides, or null. */
  nodeAt({ x, y, z }: Vec3): number | null {
    const near: { node: number; distance: number }[] = []
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const node of this.cells.get(cellKey(x + dx * GRID, z + dz * GRID)) ?? []) {
          const { position } = this.nodes[node]!
          const height = Math.abs(position.y - y)
          if (height < FLOOR_TOLERANCE)
            near.push({ node, distance: Math.hypot(position.x - x, position.z - z) + height })
        }
      }
    }
    near.sort((a, b) => a.distance - b.distance)
    return near.find(({ node }) => this.canSee({ x, y, z }, this.nodes[node]!.position))?.node ?? null
  }

  /** From chest to chest. */
  private canSee(from: Vec3, to: Vec3): boolean {
    const path = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
    const distance = Math.hypot(path.x, path.y, path.z)
    if (distance < 1e-3) return true
    const direction = { x: path.x / distance, y: path.y / distance, z: path.z / distance }
    return !this.world.castRay({ x: from.x, y: from.y + 1, z: from.z }, direction, distance)
  }

  /** Dijkstra from the destination, once for everybody who goes there. */
  routeTo(goal: number): Route {
    const known = this.routes.get(goal)
    if (known) {
      // The least recently used are forgotten first.
      this.routes.delete(goal)
      this.routes.set(goal, known)
      return known
    }
    const count = this.nodes.length
    const route: Route = {
      seconds: new Float32Array(count).fill(Infinity),
      link: new Int8Array(count).fill(-1),
    }
    route.seconds[goal] = 0
    const { first, from: origins, link: links, cost: costs } = this.arrivals
    // Places sorted by tenths of a second. Several visits to the same one are rare, and harmless.
    const waiting: number[][] = [[goal]]
    for (let slice = 0; slice < waiting.length; slice++) {
      const places = waiting[slice] ?? []
      for (let i = 0; i < places.length; i++) {
        const node = places[i]!
        const spent = route.seconds[node]!
        if (Math.floor(spent / SLICE) < slice) continue
        for (let at = first[node]!; at < first[node + 1]!; at++) {
          // As it will be stored: comparing anything finer would never end.
          const total = Math.fround(spent + costs[at]!)
          const from = origins[at]!
          if (total >= route.seconds[from]!) continue
          route.seconds[from] = total
          route.link[from] = links[at]!
          ;(waiting[Math.floor(total / SLICE)] ??= []).push(from)
        }
      }
    }
    if (this.routes.size >= CACHED_ROUTES) this.routes.delete(this.routes.keys().next().value!)
    this.routes.set(goal, route)
    return route
  }

  /** Whether walking from a node in this direction stays on the floor. */
  canStep(node: number, x: number, z: number): boolean {
    return this.step(node, x, z) !== null
  }

  /** Same thing for several steps in a row. */
  canWalk(node: number, x: number, z: number, steps: number): boolean {
    let place: number | null = node
    for (let i = 0; i < steps && place !== null; i++) place = this.step(place, x, z)
    return place !== null
  }

  /** Middle of the places around a node: away from the edge when it is on one. */
  inwardOf(node: number): { x: number; z: number } {
    const around = this.nodes[node]!.links.filter(({ kind }) => kind === LINK.walk)
    const places = [node, ...around.map(({ to }) => to)].map((place) => this.nodes[place]!.position)
    const middle = (axis: 'x' | 'z') => places.reduce((sum, place) => sum + place[axis], 0) / places.length
    return { x: middle('x'), z: middle('z') }
  }

  /** Whether nothing stops nor catches someone who goes on this far in a direction. */
  isVoid(from: Vec3, x: number, z: number, reach: number): boolean {
    const ahead = { x: from.x + x * reach, y: from.y, z: from.z + z * reach }
    const places = this.cells.get(cellKey(ahead.x, ahead.z)) ?? []
    if (places.some((node) => this.nodes[node]!.position.y < from.y + FLOOR_TOLERANCE)) return false
    return this.canSee(from, ahead)
  }

  private step(node: number, x: number, z: number): number | null {
    const { position, links } = this.nodes[node]!
    const link = links.find(({ to, kind }) => {
      if (kind !== LINK.walk) return false
      const next = this.nodes[to]!.position
      const [dx, dz] = [next.x - position.x, next.z - position.z]
      return (dx * x + dz * z) / Math.hypot(dx, dz) > 0.9
    })
    return link?.to ?? null
  }

  /** Whether one can walk straight from a node to another, with some floor on both sides. */
  isStraight(from: number, to: number): boolean {
    const [start, end] = [this.nodes[from]!.position, this.nodes[to]!.position]
    const path = { x: end.x - start.x, z: end.z - start.z }
    const distance = Math.hypot(path.x, path.z)
    const count = Math.ceil(distance / (GRID / 2))
    const side = { x: (-path.z / distance) * MARGIN, z: (path.x / distance) * MARGIN }
    let node = from
    for (let i = 1; i <= count; i++) {
      const [x, z] = [start.x + (path.x * i) / count, start.z + (path.z * i) / count]
      const next = this.neighborIn(node, cellKey(x, z))
      if (next === null) return false
      node = next
      if (this.neighborIn(node, cellKey(x + side.x, z + side.z)) === null) return false
      if (this.neighborIn(node, cellKey(x - side.x, z - side.z)) === null) return false
    }
    return node === to
  }

  /** The node itself or the one next to it that is in a cell, when one can walk there. */
  private neighborIn(node: number, cell: number): number | null {
    const { position, links } = this.nodes[node]!
    if (cellKey(position.x, position.z) === cell) return node
    const link = links.find(({ to, kind }) => {
      const { position: place } = this.nodes[to]!
      return kind === LINK.walk && cellKey(place.x, place.z) === cell
    })
    return link?.to ?? null
  }
}

export function parseNavigation({ nodes, links }: NavigationFile): NavigationNode[] {
  const positions = Array.from({ length: nodes.length / 3 }, (_, i) => ({
    x: nodes[i * 3]! / 100,
    y: nodes[i * 3 + 1]! / 100,
    z: nodes[i * 3 + 2]! / 100,
  }))
  return positions.map((position, node) => {
    const numbers = links[node]!
    const result: Link[] = []
    for (let i = 0; i < numbers.length;) {
      const [to, kind, cost] = [numbers[i]!, numbers[i + 1] as LinkKind, numbers[i + 2]! / 1000]
      i += 3
      let toward = positions[to]!
      if (kind === LINK.ride) {
        toward = { x: numbers[i]! / 100, y: position.y, z: numbers[i + 1]! / 100 }
        i += 2
      }
      result.push({ to, kind, cost, toward })
    }
    return { position, links: result }
  })
}

function byDestination(nodes: readonly NavigationNode[]) {
  const all = nodes.flatMap(({ links }, from) =>
    links.map(({ to, kind, cost }, link) => ({ from, to, link, kind, cost })),
  )
  all.sort((a, b) => a.to - b.to)
  const isOnEdge = nodes.map(({ links }) => links.filter(({ kind }) => kind === LINK.walk).length < 8)
  const first = new Int32Array(nodes.length + 1)
  for (const { to } of all) first[to + 1]!++
  for (let i = 1; i < first.length; i++) first[i]! += first[i - 1]!
  return {
    first,
    from: Int32Array.from(all, ({ from }) => from),
    link: Int8Array.from(all, ({ link }) => link),
    cost: Float32Array.from(
      all,
      ({ to, kind, cost }) =>
        cost + (kind === LINK.jump ? JUMP_PENALTY : 0) + (isOnEdge[to] ? EDGE_PENALTY : 0),
    ),
  }
}
