import type { Vec3 } from '@brutal-shift/shared'
import * as THREE from 'three'
import type { FlagView } from '../networking/roomView.ts'
import { ChangingValues } from './changingValues.ts'
import { assemble, block, PAINT, part, post, solid, type PropMaterials } from './modelKit.ts'
import { TEAM_COLORS } from './remotePlayers.ts'

const CLOTH = { width: 0.85, height: 0.55, segments: 10 }
/** Of the marker, as a share of the height of the picture. */
const MARKER_SIZE = 0.075

interface FlagModel {
  root: THREE.Group
  cloth: THREE.BufferGeometry
  shape: ChangingValues
  /** Of the cloth at rest. */
  rest: Float32Array
  /** Seen through walls. */
  marker: THREE.Sprite
}

/** Both flags of a match: on their stand, on the floor, or on the back of someone. */
export class Flags {
  readonly group = new THREE.Group()
  private readonly models: readonly FlagModel[]

  constructor(materials: PropMaterials) {
    this.models = TEAM_COLORS.map((color) => createFlag(color, materials))
    this.group.add(...this.models.flatMap(({ root, marker }) => [root, marker]))
    this.update(0, [], null)
  }

  /** `viewer` is where the camera is: a marker next to it would only hide things. */
  update(seconds: number, flags: readonly FlagView[], viewer: Vec3 | null): void {
    this.models.forEach((model, i) => {
      const flag = flags[i]
      model.root.visible = flag !== undefined && !flag.isInHand
      model.marker.visible = flag !== undefined && flag.isKnown && viewer !== null
      if (!flag) return
      const { x, y, z } = flag.position
      if (flag.carrier === null) {
        model.root.position.set(x, y, z)
        // Faces the ends of the map. Left on the floor, it leans.
        model.root.rotation.set(0, Math.PI / 2 + 0.3, flag.isHome ? 0 : 0.35)
      } else {
        // Strapped to the back, on the left.
        const [back, left] = [0.36, 0.16]
        model.root.position.set(
          x + Math.sin(flag.yaw) * back - Math.cos(flag.yaw) * left,
          y + 0.55,
          z + Math.cos(flag.yaw) * back + Math.sin(flag.yaw) * left,
        )
        // Seen by those who run after it.
        model.root.rotation.set(0.18, flag.yaw + 0.4, 0, 'YXZ')
      }
      wave(model, seconds + i * 2)
      if (!viewer) return
      model.marker.position.set(x, y + 2.9, z)
      if (model.marker.position.distanceTo(viewer) < 6) model.marker.visible = false
    })
  }
}

function createFlag(color: string, materials: PropMaterials): FlagModel {
  const { width, height, segments } = CLOTH
  const cloth = part(
    new THREE.BoxGeometry(width, height, 0.02, segments, 1, 1).translate(width / 2 + 0.03, 1.9, 0),
    color,
  )
  const root = new THREE.Group().add(
    solid(
      assemble([
        post(PAINT.steel, [0, 0], [0, 2.24], 0.028, 8),
        post(PAINT.dark, [0, 0], [0.75, 1.15], 0.04, 8),
        post(PAINT.dark, [0, 0], [2.24, 2.32], 0.05, 8, 0.02),
        block(PAINT.dark, [-0.02, 0.05], [1.61, 1.65], [-0.02, 0.02]),
      ]),
      materials.worldBody,
    ),
    new THREE.Mesh(cloth, materials.glow),
  )
  const marker = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: drawMarker(color),
      sizeAttenuation: false,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      fog: false,
    }),
  )
  marker.scale.setScalar(MARKER_SIZE)
  marker.renderOrder = 6
  const shape = new ChangingValues(cloth.getAttribute('position') as THREE.BufferAttribute)
  return { root, cloth, shape, rest: Float32Array.from(shape.values.array), marker }
}

/** The far end of the cloth moves the most. */
function wave({ cloth, shape, rest }: FlagModel, seconds: number): void {
  for (let i = 0; i < shape.values.count; i++) {
    const along = rest[i * 3]! / CLOTH.width
    shape.values.setZ(i, rest[i * 3 + 2]! + Math.sin(seconds * 6 - along * 5) * 0.09 * along)
  }
  cloth.setAttribute('position', shape.next())
}

function drawMarker(color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const pennant = new Path2D('M14 6 H54 L42 20 L54 34 H20 V58 H14 Z')
  context.lineWidth = 6
  context.lineJoin = 'round'
  context.strokeStyle = 'rgb(11 12 13 / 80%)'
  context.stroke(pennant)
  context.fillStyle = color
  context.fill(pennant)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
