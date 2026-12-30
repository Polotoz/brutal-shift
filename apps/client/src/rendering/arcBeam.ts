import * as THREE from 'three'
import { changing, type ChangingValues } from './changingValues.ts'

const STRANDS = [
  { width: 0.012, wander: 0.05, color: new THREE.Color(1.1, 1.3, 2.4) },
  { width: 0.045, wander: 0.09, color: new THREE.Color(0.1, 0.14, 0.75) },
  { width: 0.007, wander: 0.24, color: new THREE.Color(0.25, 0.35, 1.5) },
  { width: 0.007, wander: 0.3, color: new THREE.Color(0.2, 0.25, 1.2) },
]
const SEGMENTS = 22
/** Seconds between two shapes of the lightning. */
const RESHAPE_SECONDS = 1 / 45

/** Lightning between two points, reshaped continuously. */
export class ArcBeam {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly positions: ChangingValues
  /** Sideways offsets of every joint, in -1..1, two per joint. */
  private readonly offsets = new Float32Array(STRANDS.length * (SEGMENTS + 1) * 2)
  private age = RESHAPE_SECONDS

  constructor() {
    const joints = STRANDS.length * (SEGMENTS + 1)
    this.positions = changing(joints * 2, 3)
    const colors = new Float32Array(joints * 6)
    const indices: number[] = []
    STRANDS.forEach(({ color }, s) => {
      for (let i = 0; i <= SEGMENTS; i++) {
        const v = (s * (SEGMENTS + 1) + i) * 2
        color.toArray(colors, v * 3)
        color.toArray(colors, v * 3 + 3)
        if (i < SEGMENTS) indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2)
      }
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', this.positions.values)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geometry.setIndex(indices)
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    )
    this.mesh.visible = false
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
  }

  stretch(dt: number, from: THREE.Vector3, to: THREE.Vector3, eye: THREE.Vector3): void {
    this.age += dt
    if (this.age >= RESHAPE_SECONDS) {
      this.age %= RESHAPE_SECONDS
      for (let i = 0; i < this.offsets.length; i++) this.offsets[i] = Math.random() * 2 - 1
    }
    const path = to.clone().sub(from)
    const reach = Math.min(1, path.length() / 6)
    const direction = path.clone().normalize()
    const side = new THREE.Vector3(0, 1, 0).cross(direction).normalize()
    const up = direction.clone().cross(side)
    const point = new THREE.Vector3()
    const across = new THREE.Vector3()
    STRANDS.forEach(({ width, wander }, s) => {
      for (let i = 0; i <= SEGMENTS; i++) {
        const joint = s * (SEGMENTS + 1) + i
        const t = i / SEGMENTS
        // Both ends stay attached.
        const swing = wander * reach * Math.sin(t * Math.PI) ** 0.6
        point
          .copy(from)
          .addScaledVector(path, t)
          .addScaledVector(side, this.offsets[joint * 2]! * swing)
          .addScaledVector(up, this.offsets[joint * 2 + 1]! * swing)
        // The ribbon always faces the eye.
        across
          .copy(point)
          .sub(eye)
          .cross(direction)
          .normalize()
          .multiplyScalar(width / 2)
        this.positions.values.setXYZ(joint * 2, point.x + across.x, point.y + across.y, point.z + across.z)
        this.positions.values.setXYZ(
          joint * 2 + 1,
          point.x - across.x,
          point.y - across.y,
          point.z - across.z,
        )
      }
    })
    this.mesh.geometry.setAttribute('position', this.positions.next())
  }
}
