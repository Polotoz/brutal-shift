import type { TextDecal } from '@brutal-shift/shared'
import * as THREE from 'three'

const ATLAS_SIZE = 2048
const MARGIN = 6
export const STENCIL_FONT = "'Big Shoulders Stencil'"

export interface DecalAtlas {
  texture: THREE.CanvasTexture
  /** Atlas rectangle of each decal: [u0, v0, u1, v1]. */
  rectangles: [number, number, number, number][]
}

/** Paints every environment marking into one texture, with worn-off paint. */
export function createDecalAtlas(decals: readonly TextDecal[], anisotropy: number): DecalAtlas {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = ATLAS_SIZE
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.textAlign = 'center'
  context.textBaseline = 'alphabetic'

  const rectangles: DecalAtlas['rectangles'] = []
  const placed = new Map<string, DecalAtlas['rectangles'][number]>()
  const order = decals.map((_, i) => i).sort((a, b) => pixelSize(decals[b]!)[1] - pixelSize(decals[a]!)[1])
  let x = MARGIN
  let y = MARGIN
  let shelf = 0
  for (const index of order) {
    const decal = decals[index]!
    const key = [decal.text, decal.color, decal.width, decal.height].join('|')
    const known = placed.get(key)
    if (known) {
      rectangles[index] = known
      continue
    }
    const [width, height] = pixelSize(decal)
    if (x + width + MARGIN > ATLAS_SIZE) {
      x = MARGIN
      y += shelf + MARGIN
      shelf = 0
    }
    if (y + height + MARGIN > ATLAS_SIZE) throw new Error('Decal atlas is full')
    context.font = `900 ${Math.round(height * 1.3)}px ${STENCIL_FONT}`
    const metrics = context.measureText(decal.text)
    const textWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight
    const textHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent
    const stretch = Math.min(1.25, width / textWidth)
    const rise = height / textHeight
    context.save()
    context.translate(x + width / 2, y + height - metrics.actualBoundingBoxDescent * rise)
    context.scale(stretch, rise)
    context.fillStyle = decal.color
    context.fillText(decal.text, 0, 0)
    context.restore()
    const rectangle: DecalAtlas['rectangles'][number] = [
      x / ATLAS_SIZE,
      1 - (y + height) / ATLAS_SIZE,
      (x + width) / ATLAS_SIZE,
      1 - y / ATLAS_SIZE,
    ]
    placed.set(key, rectangle)
    rectangles[index] = rectangle
    x += width + MARGIN
    shelf = Math.max(shelf, height)
  }
  wearPaint(context)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = anisotropy
  return { texture, rectangles }
}

function pixelSize({ width, height }: TextDecal): [number, number] {
  const density = Math.min(150, 900 / width, 330 / height)
  return [Math.round(width * density), Math.round(height * density)]
}

/** Erases random flecks and scratches, more densely in patches. */
function wearPaint(context: CanvasRenderingContext2D): void {
  let seed = 9
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  context.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 260; i++) {
    const cx = random() * ATLAS_SIZE
    const cy = random() * ATLAS_SIZE
    for (let k = 0; k < 60; k++) {
      const spread = 70 * random()
      const angle = random() * Math.PI * 2
      context.globalAlpha = 0.35 + random() * 0.6
      context.fillRect(
        cx + Math.cos(angle) * spread,
        cy + Math.sin(angle) * spread,
        1 + random() * 5,
        1 + random() * 4,
      )
    }
  }
  context.globalAlpha = 1
  context.globalCompositeOperation = 'source-over'
}
