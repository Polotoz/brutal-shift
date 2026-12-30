import type { DynamicLight, EffectProp, JumpPad, MapDefinition, Teleporter } from '@brutal-shift/shared'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createBeacon, createDust, createScreen, createShaft, type Decoration } from './atmosphere.ts'
import { createGlowMaterial } from './materials.ts'
import { replaceEach } from './shadowedLight.ts'
import { createPuffTexture } from './textures.ts'

type Update = (seconds: number, steadyLights: boolean) => void

const PUFFS_PER_EMITTER = 14

const FADING_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`

/** Everything that moves or glows in the arena and has no effect on gameplay. */
export class ArenaEffects {
  readonly group = new THREE.Group()
  /** Beams and steam: what the fog setting removes. */
  private readonly air = new THREE.Group()
  private readonly dust = createDust()
  private readonly updates: Update[] = []

  constructor(map: MapDefinition) {
    for (const light of map.dynamicLights) this.addLight(light)
    for (const effect of map.effects) {
      if (effect.type === 'shaft') this.decorate(createShaft(effect), this.air)
      else if (effect.type === 'beacon') this.decorate(createBeacon(effect))
      else if (effect.type === 'screen') this.decorate(createScreen(effect))
      else if (effect.type !== 'steam') this.addProp(effect)
    }
    this.group.add(this.air)
    this.decorate(this.dust)
    this.addSteam(map.effects.filter((e) => e.type === 'steam'))
    for (const pad of map.jumpPads) this.addJumpPad(pad)
    for (const teleporter of map.teleporters) this.addTeleporter(teleporter)
  }

  update(seconds: number, steadyLights: boolean): void {
    for (const update of this.updates) update(seconds, steadyLights)
  }

  dispose(): void {
    this.group.traverse((node) => {
      if (!(node instanceof THREE.Mesh || node instanceof THREE.Points)) return
      const { geometry, material } = node as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
      geometry.dispose()
      if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose()
      material.dispose()
    })
  }

  setQuality(particles: 'low' | 'high', fog: boolean): void {
    this.air.visible = fog
    const { geometry } = this.dust.object as THREE.Points
    geometry.setDrawRange(0, particles === 'high' ? Infinity : geometry.getAttribute('position').count / 4)
  }

  private decorate({ object, update }: Decoration, group = this.group): void {
    group.add(object)
    if (update) this.updates.push(update)
  }

  private addLight({ position, color, intensity, range, animation }: DynamicLight): void {
    const light = new THREE.PointLight(color, 0, range, 2)
    light.position.set(...position)
    this.group.add(light)
    const full = intensity * Math.PI
    this.updates.push((t, steady) => {
      let level = 1
      if (!steady && animation === 'pulse') level = 0.8 + 0.2 * Math.sin(t * 1.7) + 0.06 * Math.sin(t * 7.3)
      if (!steady && animation === 'flicker') {
        // Mostly on, with short irregular dropouts.
        const slot = Math.floor(t * 14)
        const calm = Math.sin(slot * 0.37 + position[0]) > -0.55
        level = calm ? 1 : Math.abs(Math.sin(slot * 91.7)) * 0.8
      }
      light.intensity = full * level
    })
  }

  private addProp(effect: Extract<EffectProp, { type: 'fan' | 'core' }>): void {
    if (effect.type === 'fan') {
      const { position, axis, radius, speed } = effect
      const blades = Array.from({ length: 5 }, (_, i) => {
        const blade = new THREE.BoxGeometry(radius * 0.42, radius * 0.86, 0.03)
        blade.translate(0, radius * 0.5, 0)
        blade.rotateY(0.45)
        blade.rotateZ((i / 5) * Math.PI * 2)
        return blade
      })
      const hub = new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, 0.22, 12).rotateX(Math.PI / 2)
      const mesh = new THREE.Mesh(
        mergeGeometries([...blades, hub]),
        new THREE.MeshStandardMaterial({ color: '#4b4f51', metalness: 0.4, roughness: 0.6 }),
      )
      mesh.position.set(...position)
      if (axis === 'x') mesh.rotation.y = Math.PI / 2
      if (axis === 'y') mesh.rotation.x = Math.PI / 2
      this.group.add(mesh)
      this.updates.push((t) => mesh.rotation.set(mesh.rotation.x, mesh.rotation.y, t * speed))
      return
    }

    const material = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: FADING_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float time;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          vec2 p = vec2(vUv.x * 24.0, vUv.y * 5.0);
          float n = noise(p + vec2(0.0, -time * 1.6)) * 0.6 + noise(p * 2.3 + vec2(3.0, -time * 3.1)) * 0.4;
          float rings = 0.75 + 0.25 * sin(vUv.y * 40.0 - time * 5.0);
          float heat = smoothstep(0.3, 0.8, n) * rings;
          vec3 color = mix(vec3(0.75, 0.07, 0.01), vec3(3.4, 1.05, 0.16), heat);
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(effect.radius, effect.radius, effect.height, 32, 1, true),
      material,
    )
    shell.position.set(effect.position[0], effect.position[1] + effect.height / 2, effect.position[2])
    this.group.add(shell)
    this.updates.push((t, steady) => (material.uniforms.time!.value = steady ? t * 0.3 : t))
  }

  /** Moves by itself on the graphics card: positions sent on every frame would cost more than the clouds. */
  private addSteam(emitters: Extract<EffectProp, { type: 'steam' }>[]): void {
    const puffs = emitters.flatMap((emitter, e) =>
      Array.from({ length: PUFFS_PER_EMITTER }, (_, i) => ({ ...emitter, turn: i * 2.4, e, i })),
    )
    const geometry = new THREE.BufferGeometry()
    const places = puffs.flatMap(({ position }) => position)
    const paths = puffs.flatMap(({ height, radius, turn, e, i }) => [
      height,
      radius,
      turn,
      i / PUFFS_PER_EMITTER + e * 0.13,
    ])
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3))
    geometry.setAttribute('path', new THREE.Float32BufferAttribute(paths, 4))
    const material = new THREE.PointsMaterial({
      map: createPuffTexture(),
      color: new THREE.Color(0.42, 0.44, 0.46),
      size: 2.6,
      transparent: true,
      depthWrite: false,
    })
    const time = { value: 0 }
    material.onBeforeCompile = (shader) => {
      shader.uniforms.time = time
      shader.vertexShader = replaceEach(shader.vertexShader, {
        '#include <common>':
          '#include <common>\nattribute vec4 path;\nuniform float time;\nvarying float vDensity;',
        '#include <begin_vertex>': `
          float life = fract(time * 0.11 + path.w);
          float angle = path.z + life * 1.5;
          float spread = path.y * (0.25 + life * 0.75);
          vec3 transformed = position + vec3(cos(angle) * spread, life * path.x, sin(angle) * spread);
          vDensity = sin(life * PI) * 0.12;
        `,
      })
      shader.fragmentShader = replaceEach(shader.fragmentShader, {
        '#include <common>': '#include <common>\nvarying float vDensity;',
        '#include <color_fragment>': 'diffuseColor.a *= vDensity;',
      })
    }
    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    points.renderOrder = 3
    this.air.add(points)
    this.updates.push((t) => (time.value = t))
  }

  private addJumpPad({ position, radius, target }: JumpPad): void {
    const pad = new THREE.Group()
    pad.position.set(...position)
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius + 0.14, 0.1, 8),
      new THREE.MeshStandardMaterial({ color: '#33373a', metalness: 0.5, roughness: 0.5 }),
    )
    base.position.y = 0.05
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.84, radius * 0.97, 8),
      createGlowMaterial('glowOrange'),
    )
    rim.rotation.x = -Math.PI / 2
    rim.position.y = 0.11

    // Chevrons run toward the landing spot.
    const chevronShape = new THREE.Shape([
      new THREE.Vector2(0, 0.24),
      new THREE.Vector2(0.4, -0.12),
      new THREE.Vector2(0.4, -0.3),
      new THREE.Vector2(0, 0.06),
      new THREE.Vector2(-0.4, -0.3),
      new THREE.Vector2(-0.4, -0.12),
    ])
    const chevronGeometry = new THREE.ShapeGeometry(chevronShape).rotateX(-Math.PI / 2)
    const chevrons = new THREE.Group()
    chevrons.rotation.y = Math.atan2(-(target[0] - position[0]), -(target[2] - position[2]))
    for (let i = 0; i < 3; i++) {
      const chevron = new THREE.Mesh(chevronGeometry, createGlowMaterial('glowOrange'))
      chevron.position.set(0, 0.112, 0.48 - i * 0.42)
      const full = chevron.material.color.clone()
      chevrons.add(chevron)
      this.updates.push((t) => {
        chevron.material.color.copy(full).multiplyScalar(0.18 + 0.82 * Math.max(0, Math.sin(t * 6 - i * 1.1)))
      })
    }

    const beamMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying float vFacing;
        void main() {
          vUv = uv;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          vFacing = abs(dot(normalize(normalMatrix * normal), normalize(view.xyz)));
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float time;
        varying vec2 vUv;
        varying float vFacing;
        void main() {
          // No hard edge where the surface turns away.
          float side = smoothstep(0.0, 0.8, vFacing);
          float bands = 0.55 + 0.45 * sin(vUv.y * 22.0 - time * 9.0);
          gl_FragColor = vec4(vec3(1.0, 0.36, 0.08) * pow(max(1.0 - vUv.y, 0.0), 2.0) * bands * side * 0.5, 1.0);
          #include <colorspace_fragment>
        }
      `,
    })
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 1.7, 24, 1, true),
      beamMaterial,
    )
    beam.position.y = 0.95
    beam.renderOrder = 2
    this.updates.push((t) => (beamMaterial.uniforms.time!.value = t))
    pad.add(base, rim, chevrons, beam)
    this.group.add(pad)
  }

  private addTeleporter({ trigger: { min, max } }: Teleporter): void {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader: FADING_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float time;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          vec2 p = (vUv - 0.5) * vec2(1.0, 1.15);
          float radius = length(p);
          float angle = atan(p.y, p.x) + radius * 5.0 - time * 0.9;
          float swirl = noise(vec2(cos(angle), sin(angle)) * 3.0 + vec2(radius * 9.0 - time * 1.4));
          float edge = smoothstep(0.32, 0.62, radius);
          float lines = 0.85 + 0.15 * sin(vUv.y * 220.0);
          vec3 color = mix(vec3(0.05, 0.16, 0.22), vec3(0.9, 1.9, 2.3), swirl * 0.55 + edge * 0.45) * lines;
          gl_FragColor = vec4(color, 0.82);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(max[0] - min[0], max[1] - min[1]), material)
    portal.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
    portal.renderOrder = 2
    this.group.add(portal)
    this.updates.push((t) => (material.uniforms.time!.value = t))
  }
}
