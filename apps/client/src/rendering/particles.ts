import * as THREE from 'three'
import { createCloudTexture } from './textures.ts'

export interface ParticleOptions {
  position: THREE.Vector3Like
  velocity?: THREE.Vector3Like
  color: THREE.Color
  opacity: number
  /** Meters, at birth and at death. */
  size: readonly [number, number]
  life: number
  /** Fraction of the velocity lost per second. */
  drag?: number
  gravity?: number
}

/** Fixed pool of camera-facing clouds, drawn in one call. The oldest ones are recycled first. */
export class Particles {
  readonly points: THREE.Points
  private readonly capacity: number
  private readonly fadeIn: number
  private readonly state: Float32Array
  private readonly geometry = new THREE.BufferGeometry()
  private readonly position: THREE.BufferAttribute
  private readonly color: THREE.BufferAttribute
  private readonly size: THREE.BufferAttribute
  private readonly material: THREE.ShaderMaterial
  /** Emits only one out of this many. */
  thinning = 1
  private asked = 0
  private next = 0
  private alive = 0

  /** `fadeIn` is the share of its life a particle takes to appear. */
  constructor(capacity: number, blending: THREE.Blending, fadeIn = 0) {
    this.capacity = capacity
    this.fadeIn = fadeIn
    // Per particle: velocity xyz, drag, gravity, age, life, first size, last size, opacity.
    this.state = new Float32Array(capacity * 10)
    this.position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
    this.color = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4)
    this.size = new THREE.BufferAttribute(new Float32Array(capacity), 1)
    this.geometry.setAttribute('position', this.position)
    this.geometry.setAttribute('tint', this.color)
    this.geometry.setAttribute('size', this.size)
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending,
      uniforms: { map: { value: createCloudTexture() }, scale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 tint;
        attribute float size;
        uniform float scale;
        varying vec4 vTint;
        varying vec2 vTurn;
        void main() {
          vTint = tint;
          // Every particle shows the same cloud, at its own angle.
          float angle = float(gl_VertexID) * 2.4;
          vTurn = vec2(cos(angle), sin(angle));
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = size * scale / max(0.1, -view.z);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        varying vec4 vTint;
        varying vec2 vTurn;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          vec2 at = vec2(p.x * vTurn.x - p.y * vTurn.y, p.x * vTurn.y + p.y * vTurn.x) + 0.5;
          gl_FragColor = vec4(vTint.rgb, vTint.a * texture2D(map, at).a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
    this.points = new THREE.Points(this.geometry, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = 4
  }

  emit(options: ParticleOptions): void {
    if (this.asked++ % this.thinning !== 0) return
    const { position, velocity, color, opacity, size, life, drag = 0, gravity = 0 } = options
    const i = this.next
    this.next = (this.next + 1) % this.capacity
    this.position.setXYZ(i, position.x, position.y, position.z)
    this.color.setXYZW(i, color.r, color.g, color.b, opacity)
    this.state.set(
      [
        velocity?.x ?? 0,
        velocity?.y ?? 0,
        velocity?.z ?? 0,
        drag,
        gravity,
        0,
        life,
        size[0],
        size[1],
        opacity,
      ],
      i * 10,
    )
    this.alive++
  }

  /** `pixelsPerMeter` is the height of one meter seen from one meter away. */
  update(dt: number, pixelsPerMeter: number): void {
    this.points.visible = this.alive > 0
    if (!this.points.visible) return
    this.alive = 0
    this.material.uniforms.scale!.value = pixelsPerMeter
    const { state, position } = this
    for (let i = 0; i < this.capacity; i++) {
      const s = i * 10
      const life = state[s + 6]!
      if (life === 0) continue
      const age = state[s + 5]! + dt
      state[s + 5] = age
      if (age >= life) {
        state[s + 6] = 0
        this.size.setX(i, 0)
        continue
      }
      this.alive++
      const keep = Math.exp(-state[s + 3]! * dt)
      state[s] = state[s]! * keep
      state[s + 1] = state[s + 1]! * keep - state[s + 4]! * dt
      state[s + 2] = state[s + 2]! * keep
      position.setXYZ(
        i,
        position.getX(i) + state[s]! * dt,
        position.getY(i) + state[s + 1]! * dt,
        position.getZ(i) + state[s + 2]! * dt,
      )
      const progress = age / life
      this.size.setX(i, state[s + 7]! + (state[s + 8]! - state[s + 7]!) * Math.sqrt(progress))
      const appeared = progress < this.fadeIn ? progress / this.fadeIn : 1
      this.color.setW(i, state[s + 9]! * appeared * (1 - progress) ** 1.5)
    }
    position.needsUpdate = true
    this.color.needsUpdate = true
    this.size.needsUpdate = true
  }
}
