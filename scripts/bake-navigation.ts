/**
 * Finds every place of a map where a player can stand and every way between them, by walking,
 * falling and jumping with the real simulation. Bots follow the result.
 *
 * Usage: node scripts/bake-navigation.ts, or `pnpm bake`. Only does the maps that need it.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isMainThread, Worker, workerData } from 'node:worker_threads'
import {
  cellKey,
  GRID,
  LINK,
  navigationFingerprint,
  navigationUrl,
  type LinkKind,
  type NavigationFile,
} from '../apps/server/src/bots/navigation.ts'
import {
  createPlayerState,
  DEFAULT_MOVEMENT,
  initPhysics,
  Level,
  MAP_IDS,
  MAPS,
  TICK_SECONDS,
  vec3,
  type MapId,
  type PlayerState,
  type Vec3,
} from '../packages/shared/src/index.ts'

const DIRECTIONS = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI) / 4
  return [Math.round(Math.sin(angle)), Math.round(Math.cos(angle))] as const
})
const RUN = DEFAULT_MOVEMENT.groundSpeed
/** How close to the middle of a cell counts as there, meters. */
const ARRIVAL = 0.2
/** Two floors closer than this are the same one, meters. */
const SAME_FLOOR = 0.5
/** Ticks allowed to reach a neighbor, and to land. */
const WALK_TICKS = 70
const FLIGHT_TICKS = 480
/** Jumps must work with this much speed as well as with a full run: bots rarely arrive in line. */
const SLOW_RUN = 3

interface BakedLink {
  to: number
  kind: LinkKind
  cost: number
  toward?: Vec3
}

interface Arrival {
  state: PlayerState
  ticks: number
  kind: LinkKind
}

class Explorer {
  readonly positions: Vec3[] = []
  readonly links: BakedLink[][] = []
  private readonly cells = new Map<number, number[]>()
  private readonly level: Level

  constructor(id: MapId) {
    this.level = new Level(MAPS[id], { ...DEFAULT_MOVEMENT })
    for (const spawn of this.level.map.spawns) this.settle(this.level.spawn(spawn))
    for (let node = 0; node < this.positions.length; node++) {
      this.links.push([])
      for (const direction of DIRECTIONS) this.explore(node, direction)
    }
    this.links.forEach((links, node) => {
      this.links[node] = links.filter((link) => link.kind !== LINK.jump || !this.isWalkable(node, link))
    })
  }

  private explore(node: number, [dx, dz]: readonly [number, number]): void {
    const from = this.positions[node]!
    const to = vec3(from.x + dx * GRID, from.y, from.z + dz * GRID)
    // From the grid, not from where someone happened to stop.
    to.x = Math.round(to.x / GRID) * GRID
    to.z = Math.round(to.z / GRID) * GRID
    const direction = vec3(dx / Math.hypot(dx, dz), 0, dz / Math.hypot(dx, dz))
    const walk = this.walk(this.stand(from), to)
    if (walk?.kind === LINK.walk) {
      this.connect(node, this.settle(walk.state), LINK.walk, (Math.hypot(dx, dz) * GRID) / RUN)
      return
    }
    // Falls must be survived at any speed.
    const run = walk && this.walk(this.stand(from, direction, RUN), to)
    if (walk && run) {
      if (walk.kind === LINK.ride) this.connect(node, this.settle(run.state), LINK.ride, seconds(run), to)
      else if (this.isSafe(from, direction, to))
        this.connect(node, this.settle(run.state), LINK.drop, seconds(run))
    }
    this.jump(node, direction)
  }

  /** Whether running off the ledge while coming from somewhere else is survived as well. */
  private isSafe(from: Vec3, { x, z }: Vec3, to: Vec3): boolean {
    const half = Math.SQRT1_2
    return [vec3((x - z) * half, 0, (x + z) * half), vec3((x + z) * half, 0, (z - x) * half)].every(
      (course) => this.walk(this.stand(from, course, RUN), to),
    )
  }

  private jump(node: number, direction: Vec3): void {
    const from = this.positions[node]!
    const yaw = Math.atan2(-direction.x, -direction.z)
    const [fast, slow] = [RUN, SLOW_RUN].map((speed) => {
      const state = this.stand(from, direction, speed)
      return this.fly(state, { forward: 1, right: 0, jump: true, yaw })
    })
    if (!fast || !slow || fast.kind === LINK.ride || slow.kind === LINK.ride) return
    const [a, b] = [fast.state.position, slow.state.position]
    // Lower down, running off the ledge does the same.
    if (Math.min(a.y, b.y) < from.y - SAME_FLOOR || Math.abs(a.y - b.y) > SAME_FLOOR) return
    this.connect(node, this.settle(fast.state), LINK.jump, seconds(fast))
  }

  private stand(at: Vec3, direction = vec3(), speed = 0): PlayerState {
    const state = createPlayerState({ ...at })
    state.velocity = vec3(direction.x * speed, 0, direction.z * speed)
    state.grounded = true
    return state
  }

  /** Walks toward a place, until arrived or landed somewhere else. Null when blocked or dead. */
  private walk(state: PlayerState, to: Vec3): Arrival | null {
    let airborne = 0
    for (let ticks = 1; ticks <= WALK_TICKS; ticks++) {
      const [x, z] = [to.x - state.position.x, to.z - state.position.z]
      if (Math.hypot(x, z) < ARRIVAL && state.grounded) return { state, ticks, kind: LINK.walk }
      const input = { forward: 1, right: 0, jump: false, yaw: Math.atan2(-x, -z) }
      const { died, jumpPad, teleport } = this.level.tick(state, input, TICK_SECONDS)
      if (died) return null
      if (jumpPad || teleport) {
        const landing = this.fly(state, { ...input, forward: 0 })
        return landing && { ...landing, ticks: landing.ticks + ticks, kind: LINK.ride }
      }
      airborne = state.grounded ? 0 : airborne + 1
      if (airborne < 6) continue
      const landing = this.fly(state, input)
      return landing && { ...landing, ticks: landing.ticks + ticks }
    }
    return null
  }

  /** Keeps the same keys until landed. */
  private fly(state: PlayerState, input: Parameters<Level['tick']>[1]): Arrival | null {
    let kind: LinkKind = LINK.drop
    for (let ticks = 1; ticks <= FLIGHT_TICKS; ticks++) {
      const { died, jumpPad, teleport } = this.level.tick(state, input, TICK_SECONDS)
      if (died) return null
      if (jumpPad || teleport) kind = LINK.ride
      if (state.grounded) return { state, ticks, kind }
    }
    return null
  }

  /** Node where someone stands, in the middle of the cell when it can be reached. */
  private settle({ position }: PlayerState): number {
    const middle = vec3(
      Math.round(position.x / GRID) * GRID,
      position.y,
      Math.round(position.z / GRID) * GRID,
    )
    const walk = this.walk(this.stand(position), middle)
    const place = walk?.kind === LINK.walk ? walk.state.position : position
    const key = cellKey(place.x, place.z)
    const cell = this.cells.get(key) ?? []
    this.cells.set(key, cell)
    const known = cell.find((node) => Math.abs(this.positions[node]!.y - place.y) < SAME_FLOOR)
    if (known !== undefined) return known
    cell.push(this.positions.length)
    return this.positions.push({ ...place }) - 1
  }

  private connect(from: number, to: number, kind: LinkKind, cost: number, toward?: Vec3): void {
    if (from === to) return
    const links = this.links[from]!
    const known = links.find((link) => link.to === to)
    if (!known) links.push({ to, kind, cost, ...(toward && { toward }) })
    else if (cost < known.cost && kind === LINK.walk) Object.assign(known, { kind, cost })
  }

  /** Whether walking there takes about as long as jumping. */
  private isWalkable(from: number, { to, cost }: BakedLink): boolean {
    const limit = cost * 1.5
    const reached = new Map([[from, 0]])
    // Costs only grow a little at each step: the order does not matter much, revisiting does.
    const queue = [from]
    for (let i = 0; i < queue.length; i++) {
      const spent = reached.get(queue[i]!)!
      for (const link of this.links[queue[i]!]!) {
        const total = spent + link.cost
        if (link.kind !== LINK.walk || total > limit || total >= (reached.get(link.to) ?? Infinity)) continue
        reached.set(link.to, total)
        queue.push(link.to)
      }
    }
    return reached.has(to)
  }
}

const seconds = ({ ticks }: Arrival): number => ticks * TICK_SECONDS
const centimeters = (meters: number): number => Math.round(meters * 100)

function bake(id: MapId): void {
  const started = performance.now()
  const { positions, links } = new Explorer(id)
  const file: NavigationFile = {
    fingerprint: navigationFingerprint(MAPS[id]),
    nodes: positions.flatMap(({ x, y, z }) => [x, y, z].map(centimeters)),
    links: links.map((all) =>
      all.flatMap(({ to, kind, cost, toward }) => [
        to,
        kind,
        Math.round(cost * 1000),
        ...(toward ? [centimeters(toward.x), centimeters(toward.z)] : []),
      ]),
    ),
  }
  writeFileSync(navigationUrl(id), `${JSON.stringify(file)}\n`)
  const counts = Object.entries(LINK).map(
    ([name, kind]) => `${links.flat().filter((link) => link.kind === kind).length} ${name}`,
  )
  const time = ((performance.now() - started) / 1000).toFixed(1)
  console.log(`${id}: ${positions.length} places, links: ${counts.join(', ')} (${time} s)`)
}

function isOutdated(id: MapId): boolean {
  if (!existsSync(navigationUrl(id))) return true
  const { fingerprint } = JSON.parse(readFileSync(navigationUrl(id), 'utf8')) as NavigationFile
  return fingerprint !== navigationFingerprint(MAPS[id])
}

if (isMainThread) {
  const outdated = MAP_IDS.filter(isOutdated)
  if (outdated.length === 0) console.log('Every navigation is up to date.')
  // One thread per map. An error in any of them ends the process.
  for (const id of outdated) new Worker(new URL(import.meta.url), { workerData: id })
} else {
  await initPhysics()
  bake(workerData as MapId)
}
