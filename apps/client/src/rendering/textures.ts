import type { MaterialId } from '@brutal-shift/shared'
import * as THREE from 'three'

/*
 * Original tileable textures, synthesized at startup. Every painter receives coordinates in 0..1
 * and must wrap around at the borders.
 */

const SIZE = 512

type Color = readonly [number, number, number]
interface Texel {
  color: Color
  /** Relief in 0..1, turned into the normal map and a touch of baked shading. */
  height: number
}
type Painter = (u: number, v: number) => Texel

export interface SurfaceTextures {
  map: THREE.DataTexture
  normalMap: THREE.DataTexture
}

const hash = (x: number, y: number, seed: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}
const smooth = (t: number): number => t * t * (3 - 2 * t)
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const clamp = (x: number): number => Math.min(1, Math.max(0, x))
const step = (low: number, high: number, x: number): number => smooth(clamp((x - low) / (high - low)))
const mixColor = (a: Color, b: Color, t: number): Color => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
]
const scale = (c: Color, s: number): Color => [c[0] * s, c[1] * s, c[2] * s]
const channel = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16) / 255
const colors = new Map<string, Color>()
/** Painters ask for the same few colors at every texel. */
function rgb(hex: string): Color {
  let color = colors.get(hex)
  if (!color) colors.set(hex, (color = [channel(hex, 1), channel(hex, 3), channel(hex, 5)]))
  return color
}

/** Value noise repeating every `px` × `py` cells. */
function noise(u: number, v: number, px: number, py: number, seed: number): number {
  const x = u * px
  const y = v * py
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = smooth(x - x0)
  const fy = smooth(y - y0)
  const left = ((x0 % px) + px) % px
  const top = ((y0 % py) + py) % py
  const right = (left + 1) % px
  const bottom = (top + 1) % py
  return mix(
    mix(hash(left, top, seed), hash(right, top, seed), fx),
    mix(hash(left, bottom, seed), hash(right, bottom, seed), fx),
    fy,
  )
}

function fbm(u: number, v: number, period: number, octaves: number, seed: number): number {
  let total = 0
  let amplitude = 0.5
  let p = period
  for (let i = 0; i < octaves; i++) {
    total += noise(u, v, p, p, seed + i) * amplitude
    amplitude *= 0.5
    p *= 2
  }
  return total / (1 - amplitude * 2)
}

/** Distance to the nearest line of a repeating grid, in tile units. */
const seam = (x: number, count: number): number => {
  const f = (x * count) % 1
  return Math.min(f, 1 - f) / count
}

const painters: Record<Exclude<MaterialId, `glow${string}`>, Painter> = {
  // Board-formed concrete: 4 m panels, plank relief, tie holes, water streaks.
  concrete: (u, v) => {
    const plank = Math.floor(v * 16)
    const tone = hash(plank, Math.floor(u * 2), 3)
    const grain = fbm(u, v, 8, 5, 11)
    const fine = noise(u, v, 256, 256, 21)
    const streak = noise(u, v, 90, 2, 31) * step(0.45, 0.95, noise(u, v, 14, 1, 32))
    const joint =
      step(0.0035, 0.0008, seam(v, 16)) * 0.35 + step(0.0035, 0.001, Math.min(seam(u, 1), seam(v, 2)))
    const hx = Math.abs(((u * 2) % 1) - 0.5) / 2
    const hy = Math.abs(((v * 2) % 1) - 0.5) / 2
    const hole = step(0.0085, 0.006, Math.hypot(hx - 0.125, hy))
    const light = 0.86 + (tone - 0.5) * 0.1 + (grain - 0.5) * 0.24 + (fine - 0.5) * 0.09 - streak * 0.2
    const color = mixColor(rgb('#7d7a71'), rgb('#6a6961'), streak)
    return {
      color: scale(color, light * (1 - joint * 0.35) * (1 - hole * 0.7)),
      height:
        0.6 + (tone - 0.5) * 0.22 + (grain - 0.5) * 0.4 + (fine - 0.5) * 0.12 - joint * 0.4 - hole * 0.6,
    }
  },
  concreteDark: (u, v) => {
    const grain = fbm(u, v, 6, 5, 41)
    const fine = noise(u, v, 256, 256, 42)
    const pits = step(0.8, 0.9, noise(u, v, 96, 96, 43)) * step(0.45, 0.6, grain)
    const joint = step(0.004, 0.001, Math.min(seam(u, 2), seam(v, 2)))
    const light = 0.88 + (grain - 0.5) * 0.28 + (fine - 0.5) * 0.09
    return {
      color: scale(rgb('#5a5a56'), light * (1 - joint * 0.45) * (1 - pits * 0.35)),
      height: 0.6 + (grain - 0.5) * 0.5 + (fine - 0.5) * 0.1 - joint * 0.5 - pits * 0.5,
    }
  },
  // Worn slab: expansion joints, cracks, oil stains, polished paths.
  concreteFloor: (u, v) => {
    const grain = fbm(u, v, 5, 6, 51)
    const fine = noise(u, v, 256, 256, 52)
    const warpU = u + (fbm(u, v, 6, 3, 53) - 0.5) * 0.12
    const crackField = Math.abs(fbm(warpU, v, 3, 4, 54) - 0.5)
    const crack = step(0.004, 0.0005, crackField) * step(0.55, 0.75, noise(u, v, 5, 5, 55))
    const stain = step(0.56, 0.72, fbm(u, v, 3, 4, 56))
    const joint = step(0.005, 0.0015, Math.min(seam(u, 1), seam(v, 1)))
    const light = 0.85 + (grain - 0.5) * 0.3 + (fine - 0.5) * 0.12
    return {
      color: scale(
        mixColor(rgb('#6f6d66'), rgb('#4c4a45'), stain * 0.4),
        light * (1 - joint * 0.6) * (1 - crack * 0.5),
      ),
      height: 0.6 + (grain - 0.5) * 0.25 + (fine - 0.5) * 0.12 - joint * 0.6 - crack * 0.5,
    }
  },
  steel: (u, v) => {
    const brushed = noise(u, v, 6, 200, 61)
    const grime = fbm(u, v, 5, 4, 62)
    const joint = step(0.006, 0.002, Math.min(seam(u, 2), seam(v, 2)))
    const rx = Math.abs(((u * 8 + 0.5) % 1) - 0.5) / 8
    const ry = Math.abs(((v * 2) % 1) - 0.5) / 2
    const rivet = step(0.011, 0.007, Math.hypot(rx, 0.22 - ry))
    const rusty = step(0.58, 0.75, grime)
    const light = 0.85 + (brushed - 0.5) * 0.18 + (grime - 0.5) * 0.4 + rivet * 0.25
    return {
      color: scale(mixColor(rgb('#5c6063'), rgb('#5b4334'), rusty * 0.65), light * (1 - joint * 0.6)),
      height: 0.5 + (brushed - 0.5) * 0.08 + rivet * 0.5 - joint * 0.5,
    }
  },
  // Faded ochre paint, chipped down to primer and rust: marks edges and freight.
  paintedSteel: (u, v) => {
    const wear = fbm(u, v, 6, 5, 71)
    const fine = noise(u, v, 128, 128, 72)
    const chipped = step(0.57, 0.6, wear + (fine - 0.5) * 0.08)
    const streak = noise(u, v, 40, 2, 73)
    const paint = scale(rgb('#94793a'), 0.8 + (fine - 0.5) * 0.08 - streak * 0.22 + (wear - 0.5) * 0.3)
    const joint = step(0.006, 0.002, Math.min(seam(u, 2), seam(v, 2)))
    return {
      color: scale(mixColor(paint, scale(rgb('#50382a'), 0.7 + fine * 0.5), chipped), 1 - joint * 0.5),
      height: 0.6 - chipped * 0.25 + (fine - 0.5) * 0.06 - joint * 0.4,
    }
  },
  rust: (u, v) => {
    const large = fbm(u, v, 4, 5, 81)
    const fine = fbm(u, v, 48, 3, 82)
    const color = mixColor(rgb('#4b3126'), rgb('#8a5330'), step(0.35, 0.7, large))
    return { color: scale(color, 0.62 + fine * 0.75), height: 0.4 + large * 0.3 + fine * 0.35 }
  },
  // Welded bar grating over darkness.
  grate: (u, v) => {
    const bearing = step(0.02, 0.012, seam(u, 16))
    const crossing = step(0.012, 0.007, seam(v, 8))
    const bar = Math.max(bearing, crossing)
    const grime = fbm(u, v, 6, 4, 91)
    return {
      color: scale(mixColor(rgb('#1c1e20'), rgb('#7b7f80'), bar), 0.65 + grime * 0.6),
      height: bar,
    }
  },
  // Glazed tiles, 15 cm wide: yellowed, chipped, some of them gone.
  tile: (u, v) => {
    const column = Math.floor(u * 8)
    const row = Math.floor(v * 8)
    const tone = hash(column, row, 101)
    const missing = hash(column, row, 102) > 0.955 ? 1 : 0
    const grout = step(0.0095, 0.006, Math.min(seam(u, 8), seam(v, 8)))
    const grime = fbm(u, v, 4, 5, 103)
    const drip = noise(u, v, 40, 2, 104) * step(0.5, 0.9, noise(u, v, 9, 1, 105))
    const crack =
      step(0.006, 0.001, Math.abs(fbm(u, v, 5, 4, 106) - 0.5)) * step(0.55, 0.7, noise(u, v, 4, 4, 107))
    const glaze = mixColor(rgb('#8b9d9a'), rgb('#6d7468'), step(0.45, 0.75, grime) * 0.8 + drip * 0.3)
    const light = (0.92 + (tone - 0.5) * 0.16 - drip * 0.22) * (1 - crack * 0.45)
    const bare = Math.max(grout, missing)
    return {
      color: mixColor(scale(glaze, light), scale(rgb('#3d3c38'), 0.7 + grime * 0.6), bare),
      height: 0.7 + (tone - 0.5) * 0.06 - bare * 0.45 - crack * 0.1,
    }
  },
  // Corrugated sheet, scorched and rusting from the bottom of each wave.
  corrugated: (u, v) => {
    const wave = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 12)
    const grime = fbm(u, v, 5, 5, 111)
    const streak = noise(u, v, 60, 2, 112)
    const rusty = step(0.5, 0.72, grime + (1 - wave) * 0.1 + (streak - 0.5) * 0.16)
    const joint = step(0.005, 0.0015, seam(v, 1))
    const light = 0.62 + wave * 0.45 + (grime - 0.5) * 0.25 - streak * 0.1
    return {
      color: scale(mixColor(rgb('#666a6b'), rgb('#6e4128'), rusty * 0.85), light * (1 - joint * 0.5)),
      height: wave * 0.7 + (grime - 0.5) * 0.08 - joint * 0.3,
    }
  },
  hazard: (u, v) => {
    const stripe = ((u + v) * 2) % 1
    const yellow = step(0, 0.02, stripe) * step(0.52, 0.5, stripe)
    const wear = step(0.56, 0.68, fbm(u, v, 5, 5, 95))
    const grime = fbm(u, v, 8, 4, 96)
    const paint = mixColor(rgb('#191a1b'), rgb('#e7b52a'), yellow)
    return {
      color: scale(mixColor(paint, rgb('#4d4b45'), wear * 0.75), 0.62 + grime * 0.55),
      height: 0.6 - wear * 0.2,
    }
  },
}

function dataTexture(
  data: Uint8Array<ArrayBuffer>,
  colorSpace: THREE.ColorSpace,
  anisotropy: number,
): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = anisotropy
  texture.colorSpace = colorSpace
  texture.needsUpdate = true
  return texture
}

export function createSurfaceTextures(id: keyof typeof painters, anisotropy: number): SurfaceTextures {
  const paint = painters[id]
  const heights = new Float32Array(SIZE * SIZE)
  const albedo = new Uint8Array(SIZE * SIZE * 4)
  const normals = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const { color, height } = paint(x / SIZE, y / SIZE)
      const i = y * SIZE + x
      heights[i] = height
      for (let c = 0; c < 3; c++) albedo[i * 4 + c] = clamp(color[c]!) * 255
      albedo[i * 4 + 3] = 255
    }
  }
  const at = (x: number, y: number) => heights[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]!
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2
      const inverse = 1 / Math.hypot(dx, dy, 1)
      normals[i] = (-dx * inverse * 0.5 + 0.5) * 255
      normals[i + 1] = (-dy * inverse * 0.5 + 0.5) * 255
      normals[i + 2] = (inverse * 0.5 + 0.5) * 255
      normals[i + 3] = 255
      // The lightmap ignores normal maps, so part of the relief is painted in as light from above.
      const shade = 1 - Math.max(-0.35, Math.min(0.35, dy * 0.55))
      for (let c = 0; c < 3; c++) albedo[i + c] = Math.min(255, albedo[i + c]! * shade)
    }
  }
  return {
    map: dataTexture(albedo, THREE.SRGBColorSpace, anisotropy),
    normalMap: dataTexture(normals, THREE.NoColorSpace, anisotropy),
  }
}

/** Soft round puff used by steam. */
export function createPuffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 30)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.35)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(canvas)
}

/** Light grey wear multiplied over the plain colors of weapons, targets and items. */
export function createWearTexture(anisotropy: number): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE
      const v = y / SIZE
      const grime = fbm(u, v, 5, 5, 101)
      const brushed = noise(u, v, 8, 220, 102)
      const scratch = step(0.93, 0.97, noise(u, v, 120, 5, 103)) * step(0.5, 0.7, noise(u, v, 6, 6, 104))
      const light = 0.84 + (grime - 0.5) * 0.7 + (brushed - 0.5) * 0.14 + scratch * 0.25
      const value = clamp(light) * 255
      data.set([value, value, value, 255], (y * SIZE + x) * 4)
    }
  }
  return dataTexture(data, THREE.SRGBColorSpace, anisotropy)
}

/** Irregular star used by muzzle flashes. */
export function createFlashTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  context.translate(64, 64)
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 62)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.7)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.beginPath()
  const points = 14
  for (let i = 0; i < points * 2; i++) {
    const angle = (i / points) * Math.PI
    const radius = i % 2 ? 14 : 34 + hash(i, 0, 111) * 28
    context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  }
  context.fill()
  return new THREE.CanvasTexture(canvas)
}

/** Burnt circle left by explosions and, much smaller, by bullets. White on transparent. */
export function createScorchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const image = context.createImageData(128, 128)
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const dx = (x - 63.5) / 63.5
      const dy = (y - 63.5) / 63.5
      const ragged = fbm(x / 128, y / 128, 6, 4, 121)
      const alpha = step(1, 0.15, Math.hypot(dx, dy) + (ragged - 0.5) * 0.9 * Math.hypot(dx, dy))
      image.data.set([255, 255, 255, alpha * 255], (y * 128 + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  return new THREE.CanvasTexture(canvas)
}

/** Ragged cloud for fire and smoke. White, the shape is in the alpha channel. */
export function createCloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const image = context.createImageData(128, 128)
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const radius = Math.hypot(x - 63.5, y - 63.5) / 60
      const ragged = fbm(x / 128, y / 128, 4, 4, 131) - 0.5
      // The last factor guarantees empty borders whatever the noise.
      const alpha = step(1, 0.2, radius + ragged * 1.1) * step(1, 0.8, radius)
      image.data.set([255, 255, 255, alpha * 255], (y * 128 + x) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  return new THREE.CanvasTexture(canvas)
}
