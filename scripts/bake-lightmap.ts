/**
 * Bakes direct light (soft shadows), ambient occlusion and one light bounce for the maps.
 * Usage: pnpm bake [map...]. Without any name, bakes the maps whose lighting is outdated.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { crc32, deflateSync } from 'node:zlib'
import {
  buildMapSurfaces,
  CollisionWorld,
  cross,
  dot,
  fromTuple,
  initPhysics,
  layoutFingerprint,
  LIGHTMAP_RANGE,
  lightingFingerprint,
  normalize,
  MAP_IDS,
  MAPS,
  vec3,
  type MapId,
  type Surface,
  type Vec3,
} from '../packages/shared/src/index.ts'

const directory = new URL(`../apps/client/public/assets/maps/`, import.meta.url)
/** Each map gets its own process: everything below only knows one. */
const chosen = isMainThread ? process.argv[2] : (workerData as Job).map
const map = MAPS[chosen as MapId] ?? MAPS[MAP_IDS[0]]
const AO_RAYS = 40
const AO_DISTANCE = 14
const SHADOW_SAMPLES = 4
const GRID_CELL = 1.5
const SURFACE_ALBEDO = 0.42
/** Keeps the darkest corners readable: gameplay comes before realism. */
const AMBIENT = vec3(0.17, 0.185, 0.21)
const BOUNCE_STRENGTH = 1.5

type Job = {
  map: string
  phase: 'grid' | 'texels'
  worker: number
  workers: number
  grid: SharedArrayBuffer
  pixels: SharedArrayBuffer
}

const layout = buildMapSurfaces(map)
const { surfaces, width, height } = layout
const lights = map.bakedLights.map((light) => ({
  from: fromTuple(light.position),
  to: fromTuple(light.to ?? light.position),
  color: linearColor(light.color),
  intensity: light.intensity,
  range: light.range,
}))
const min = fromTuple(map.bounds.min)
const max = fromTuple(map.bounds.max)
const cells = [
  Math.ceil((max.x - min.x) / GRID_CELL) + 1,
  Math.ceil((max.y - min.y) / GRID_CELL) + 1,
  Math.ceil((max.z - min.z) / GRID_CELL) + 1,
] as const
const cellCount = cells[0] * cells[1] * cells[2]

async function main(): Promise<void> {
  const started = performance.now()
  const workers = Math.max(1, Math.min(6, availableParallelism() - 2))
  const grid = new SharedArrayBuffer(cellCount * 3 * 4)
  const pixels = new SharedArrayBuffer(width * height * 4 * 4)
  for (const phase of ['grid', 'texels'] as const) {
    await Promise.all(
      Array.from({ length: workers }, (_, worker) => {
        const job: Job = { map: map.id, phase, worker, workers, grid, pixels }
        return new Promise<void>((resolve, reject) => {
          new Worker(new URL(import.meta.url), { workerData: job })
            .once('message', resolve)
            .once('error', reject)
        })
      }),
    )
  }
  const image = new Float32Array(pixels)
  for (const s of surfaces) dilate(image, s)
  writeFileSync(new URL(`${map.id}.png`, directory), encodePng(image))
  writeFileSync(
    new URL(`${map.id}.json`, directory),
    `${JSON.stringify({ fingerprint: lightingFingerprint(map), layout: layoutFingerprint(layout) })}\n`,
  )
  console.log(
    `Baked ${surfaces.length} surfaces and ${lights.length} lights into ${fileURLToPath(directory)}${map.id}.png ` +
      `(${width}x${height}) in ${((performance.now() - started) / 1000).toFixed(1)} s`,
  )
}

async function work({ phase, worker, workers, grid, pixels }: Job): Promise<void> {
  await initPhysics()
  // Decorations cast shadows too, except light sources and paper-thin paint.
  const occluders = map.brushes.filter(
    (b) => !b.material.startsWith('glow') && !(b.decorative && b.material === 'hazard'),
  )
  const world = new CollisionWorld(occluders, 1.8, 0.32)
  const random = createRandom(worker + 1)
  const irradiance = new Float32Array(grid)
  if (phase === 'grid') {
    for (let i = worker; i < cellCount; i += workers) {
      const position = cellPosition(i)
      const total = vec3()
      if (world.castRay(position, vec3(0, 1, 0), 0.001) === null)
        directLight(world, position, null, 1, random, total)
      irradiance.set([total.x, total.y, total.z], i * 3)
    }
  } else {
    const image = new Float32Array(pixels)
    for (let i = worker; i < surfaces.length; i += workers)
      bakeSurface(world, surfaces[i]!, irradiance, image, random)
  }
  parentPort!.postMessage('done')
}

function bakeSurface(
  world: CollisionWorld,
  surface: Surface,
  grid: Float32Array,
  image: Float32Array,
  random: () => number,
): void {
  const { chart, origin, u, v, size, normals, vertices } = surface
  if (!chart) return
  const smooth = normals.some((n) => dot(n, normals[0]!) < 0.9999)
  for (let y = 0; y < chart.height; y++) {
    for (let x = 0; x < chart.width; x++) {
      const s = (x / (chart.width - 1)) * size[0]
      const t = (y / (chart.height - 1)) * size[1]
      const flat = vec3(
        origin.x + u.x * s + v.x * t,
        origin.y + u.y * s + v.y * t,
        origin.z + u.z * s + v.z * t,
      )
      const normal = smooth ? interpolateNormal(flat, vertices, normals) : normals[0]!
      const position = vec3(flat.x + normal.x * 0.04, flat.y + normal.y * 0.04, flat.z + normal.z * 0.04)
      const pixel = ((chart.y + y) * width + chart.x + x) * 4
      // Texels buried in other geometry stay invalid (alpha 0) and are filled from their neighbors.
      if (world.castRay(position, normal, 0.001) !== null) continue

      const total = vec3()
      directLight(world, position, normal, SHADOW_SAMPLES, random, total)
      const bounce = vec3()
      let open = 0
      const tangent = normalize(
        Math.abs(normal.y) > 0.9 ? cross(normal, vec3(1, 0, 0)) : cross(normal, vec3(0, 1, 0)),
      )
      const bitangent = cross(normal, tangent)
      const turn = random() * Math.PI * 2
      for (let i = 0; i < AO_RAYS; i++) {
        // Cosine-weighted spiral over the hemisphere.
        const r2 = (i + random()) / AO_RAYS
        const angle = turn + i * 2.399963
        const r = Math.sqrt(r2)
        const a = Math.cos(angle) * r
        const b = Math.sin(angle) * r
        const c = Math.sqrt(1 - r2)
        const direction = vec3(
          tangent.x * a + bitangent.x * b + normal.x * c,
          tangent.y * a + bitangent.y * b + normal.y * c,
          tangent.z * a + bitangent.z * b + normal.z * c,
        )
        const distance = world.castRay(position, direction, AO_DISTANCE)?.distance ?? AO_DISTANCE
        open += Math.min(1, distance / 3)
        const near = Math.max(0, distance - 0.4)
        sampleGrid(grid, position, direction, near, bounce)
      }
      const ao = open / AO_RAYS
      const bounced = (SURFACE_ALBEDO * BOUNCE_STRENGTH) / AO_RAYS
      const grime = 0.74 + 0.5 * softNoise(position, 4.7) * (0.6 + 0.8 * softNoise(position, 1.3))
      image[pixel] = (total.x + bounce.x * bounced + AMBIENT.x * ao) * grime
      image[pixel + 1] = (total.y + bounce.y * bounced + AMBIENT.y * ao) * grime
      image[pixel + 2] = (total.z + bounce.z * bounced + AMBIENT.z * ao) * grime
      image[pixel + 3] = 1
    }
  }
}

/** Adds light received at a point. Without a normal, half the light is counted from any side. */
function directLight(
  world: CollisionWorld,
  position: Vec3,
  normal: Vec3 | null,
  samples: number,
  random: () => number,
  total: Vec3,
): void {
  for (const light of lights) {
    const linear = light.from !== light.to && dot2(light.from, light.to) > 0
    const count = linear ? samples : Math.max(1, samples >> 1)
    let received = 0
    for (let i = 0; i < count; i++) {
      const along = linear ? (i + random()) / count : 0
      const jitter = 0.12
      const dx = light.from.x + (light.to.x - light.from.x) * along + (random() - 0.5) * jitter - position.x
      const dy = light.from.y + (light.to.y - light.from.y) * along - position.y
      const dz = light.from.z + (light.to.z - light.from.z) * along + (random() - 0.5) * jitter - position.z
      const distance = Math.hypot(dx, dy, dz)
      if (distance >= light.range || distance < 1e-3) continue
      const direction = vec3(dx / distance, dy / distance, dz / distance)
      const facing = normal ? dot(normal, direction) : 0.5
      if (facing <= 0) continue
      if (world.castRay(position, direction, distance - 0.05) !== null) continue
      const window = (1 - (distance / light.range) ** 2) ** 2
      received += (facing * window) / (distance * distance + 1.5)
    }
    const scale = (received / count) * light.intensity
    total.x += light.color.x * scale
    total.y += light.color.y * scale
    total.z += light.color.z * scale
  }
}

const dot2 = (a: Vec3, b: Vec3): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2

function sampleGrid(grid: Float32Array, origin: Vec3, direction: Vec3, distance: number, total: Vec3): void {
  const index = (value: number, low: number, count: number) =>
    Math.min(count - 1, Math.max(0, Math.round((value - low) / GRID_CELL)))
  const x = index(origin.x + direction.x * distance, min.x, cells[0])
  const y = index(origin.y + direction.y * distance, min.y, cells[1])
  const z = index(origin.z + direction.z * distance, min.z, cells[2])
  const cell = (x + cells[0] * (y + cells[1] * z)) * 3
  total.x += grid[cell]!
  total.y += grid[cell + 1]!
  total.z += grid[cell + 2]!
}

function cellPosition(index: number): Vec3 {
  const x = index % cells[0]
  const y = Math.floor(index / cells[0]) % cells[1]
  const z = Math.floor(index / (cells[0] * cells[1]))
  const inset = (value: number, low: number, high: number) => Math.min(high - 0.1, Math.max(low + 0.1, value))
  return vec3(
    inset(min.x + x * GRID_CELL, min.x, max.x),
    inset(min.y + y * GRID_CELL, min.y, max.y),
    inset(min.z + z * GRID_CELL, min.z, max.z),
  )
}

/** Smooth 0..1 noise with features of `size` meters: large stains that hide texture tiling. */
function softNoise(p: Vec3, size: number): number {
  const cell = (value: number): [number, number] => {
    const scaled = value / size
    const base = Math.floor(scaled)
    const f = scaled - base
    return [base, f * f * (3 - 2 * f)]
  }
  const [x, fx] = cell(p.x)
  const [y, fy] = cell(p.y)
  const [z, fz] = cell(p.z)
  let total = 0
  for (let i = 0; i < 8; i++) {
    const [dx, dy, dz] = [i & 1, (i >> 1) & 1, i >> 2]
    let h = Math.imul(x + dx, 374761393) ^ Math.imul(y + dy, 668265263) ^ Math.imul(z + dz, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz)
    total += (((h ^ (h >>> 16)) >>> 0) / 4294967295) * weight
  }
  return total
}

/** Inverse-distance blend, enough for the narrow quads of cylinders. */
function interpolateNormal(p: Vec3, vertices: Vec3[], normals: Vec3[]): Vec3 {
  const total = vec3()
  vertices.forEach((vertex, i) => {
    const weight = 1 / (dot2(p, vertex) + 1e-6)
    total.x += normals[i]!.x * weight
    total.y += normals[i]!.y * weight
    total.z += normals[i]!.z * weight
  })
  return normalize(total)
}

/** Fills invalid texels and the padding around a chart from valid neighbors. */
function dilate(image: Float32Array, { chart }: Surface): void {
  if (!chart) return
  const x0 = chart.x - 2
  const y0 = chart.y - 2
  const x1 = chart.x + chart.width + 2
  const y1 = chart.y + chart.height + 2
  for (let pass = 0; pass < 24; pass++) {
    const filled: [number, number, number, number][] = []
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const pixel = (y * width + x) * 4
        if (image[pixel + 3]! > 0) continue
        let r = 0
        let g = 0
        let b = 0
        let count = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx < x0 || ny < y0 || nx >= x1 || ny >= y1) continue
            const neighbor = (ny * width + nx) * 4
            if (image[neighbor + 3]! === 0) continue
            r += image[neighbor]!
            g += image[neighbor + 1]!
            b += image[neighbor + 2]!
            count++
          }
        }
        if (count > 0) filled.push([pixel, r / count, g / count, b / count])
      }
    }
    if (filled.length === 0) break
    for (const [pixel, r, g, b] of filled) image.set([r, g, b, 1], pixel)
  }
}

function linearColor(hex: string): Vec3 {
  const channel = (offset: number) => {
    const c = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return vec3(channel(1), channel(3), channel(5))
}

/** The client samples the lightmap as an sRGB texture, which decodes this for free. */
const encodeSrgb = (value: number): number =>
  value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055

/** Deterministic, so that baking the same map twice gives the same file. */
function createRandom(seed: number): () => number {
  let state = seed * 7919
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

function encodePng(image: Float32Array): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1)
    raw[row] = 1
    const previous = [0, 0, 0]
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        const value = Math.max(0, image[(y * width + x) * 4 + c]!)
        const byte = Math.min(255, Math.round(encodeSrgb(value / LIGHTMAP_RANGE) * 255))
        raw[row + 1 + x * 3 + c] = byte - previous[c]!
        previous[c] = byte
      }
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const chunk = Buffer.alloc(body.length + 8)
  chunk.writeUInt32BE(data.length, 0)
  body.copy(chunk, 4)
  chunk.writeUInt32BE(crc32(body), body.length + 4)
  return chunk
}

function isOutdated(id: MapId): boolean {
  const file = new URL(`${id}.json`, directory)
  if (!existsSync(file)) return true
  const baked = JSON.parse(readFileSync(file, 'utf8')) as { fingerprint: string }
  return baked.fingerprint !== lightingFingerprint(MAPS[id])
}

if (!isMainThread) await work(workerData as Job)
else if (process.argv.length === 3 && MAP_IDS.some((id) => id === chosen)) await main()
else {
  const asked = process.argv.slice(2)
  const unknown = asked.filter((id) => !MAP_IDS.some((known) => known === id))
  if (unknown.length > 0) throw new Error(`Unknown map: ${unknown.join(', ')}. Maps: ${MAP_IDS.join(', ')}`)
  const outdated = asked.length > 0 ? asked : MAP_IDS.filter(isOutdated)
  if (outdated.length === 0) console.log('Every lightmap is up to date.')
  for (const id of outdated)
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), id], { stdio: 'inherit' })
}
