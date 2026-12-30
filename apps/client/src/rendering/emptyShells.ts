import * as THREE from 'three'
import { assemble, PAINT, rod } from './modelKit.ts'

/** One for each barrel of the BREACHER. */
const COUNT = 4
/** Out of view long before, seconds. */
const LIFE = 0.9
const GRAVITY = 7

interface Shell {
  mesh: THREE.Mesh
  speed: THREE.Vector3
  spin: THREE.Vector3
}

/** Empty cartridges thrown by the weapon in hand, in front of its own camera. */
export class EmptyShells {
  readonly group = new THREE.Group()
  private readonly shells: Shell[]
  private left = 0

  constructor() {
    const shape = assemble([
      rod(PAINT.red, [0, 0], [-0.026, 0.017], 0.008, 14),
      rod('#c79a4a', [0, 0], [0.014, 0.026], 0.009, 14),
    ])
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25 })
    this.shells = Array.from({ length: COUNT }, () => ({
      mesh: new THREE.Mesh(shape, material),
      speed: new THREE.Vector3(),
      spin: new THREE.Vector3(),
    }))
    this.group.add(...this.shells.map(({ mesh }) => mesh))
    this.group.visible = false
  }

  throwFrom(port: THREE.Vector3): void {
    this.left = LIFE
    this.group.visible = true
    this.shells.forEach(({ mesh, speed, spin }, i) => {
      const chance = () => Math.random() - 0.5
      mesh.position.copy(port)
      mesh.position.y += (i % 2) * 0.026
      mesh.position.z += (i >> 1) * 0.05
      mesh.rotation.set(chance() * 0.5, chance() * 0.5, 0)
      speed.set(0.75 + chance() * 0.5, 1.15 + chance() * 0.6, 0.25 + chance() * 0.5)
      spin.set(chance() * 26, chance() * 18, chance() * 8)
    })
  }

  update(dt: number): void {
    if (!this.group.visible) return
    this.left -= dt
    this.group.visible = this.left > 0
    for (const { mesh, speed, spin } of this.shells) {
      speed.y -= GRAVITY * dt
      mesh.position.addScaledVector(speed, dt)
      mesh.rotation.x += spin.x * dt
      mesh.rotation.y += spin.y * dt
      mesh.rotation.z += spin.z * dt
    }
  }
}
