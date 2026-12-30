import type { CombatEvent, Impact, Projectile, Vec3, WeaponId } from '@brutal-shift/shared'
import * as THREE from 'three'
import type { RemoteShot } from '../networking/roomView.ts'
import { ArcBeam } from './arcBeam.ts'
import { assemble, PAINT, part, rod, type PropMaterials } from './modelKit.ts'
import { ChangingValues } from './changingValues.ts'
import { Particles } from './particles.ts'
import { createScorchTexture } from './textures.ts'
import { FLASH_COLORS } from './viewModel.ts'

/** Beam of an ARC-9 held by someone else. */
interface RemoteArc {
  beam: ArcBeam
  left: number
  from: THREE.Vector3
  to: THREE.Vector3
}

interface Beam {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  width: number
  opacity: number
  left: number
  life: number
}

const BEAMS = 24
const MARKS = 160
/** Seconds during which a projectile drifts from the weapon model to its real path. */
const MUZZLE_BLEND = 0.18
const TRAIL_SECONDS = 1 / 70

const FIRE_HOT = new THREE.Color(2.2, 1.05, 0.3)
const FIRE = new THREE.Color(1.15, 0.26, 0.03)
const EMBER = new THREE.Color(1.9, 0.6, 0.1)
const SMOKE = new THREE.Color('#2a2826')
const DUST = new THREE.Color('#77736a')
const SPARK = new THREE.Color('#ffd9a0').multiplyScalar(3)
const MOLTEN = new THREE.Color(1.7, 0.62, 0.08)
const ARC_SPARK = new THREE.Color(0.5, 0.65, 2.2)
/** Seconds the ARC-9 beam stays after its last discharge: a little more than its firing interval. */
const ARC_HOLD = 0.06
const COLD = new THREE.Color('#8fdcff').multiplyScalar(2)
const COLD_SPARK = new THREE.Color('#c8f1ff').multiplyScalar(3)

const AUTOMATIC: readonly WeaponId[] = ['riveter', 'arc9', 'foundry']
/** Marks left on walls by hitscan weapons, meters. */
const HOLE_SIZES: Record<WeaponId, number> = {
  riveter: 0.085,
  breacher: 0.1,
  arc9: 0.16,
  lancer: 0.34,
  demolisher: 0,
  foundry: 0,
}

const FORWARD = new THREE.Vector3(0, 0, 1)
const spread = (amount: number) => (Math.random() - 0.5) * 2 * amount

/**
 * How far `muzzle` is from a path starting at `origin`. Along the path itself, the projectile must
 * stay where it really is.
 */
function sideways(muzzle: THREE.Vector3, origin: Vec3, direction: Vec3): THREE.Vector3 {
  const offset = muzzle.clone().sub(origin)
  return offset.addScaledVector(direction, -offset.dot(direction))
}

/** Shots, impacts, explosions and flying projectiles. */
export class CombatEffects {
  readonly group = new THREE.Group()
  private readonly fire = new Particles(700, THREE.AdditiveBlending)
  private readonly smoke = new Particles(500, THREE.NormalBlending, 0.3)
  private readonly beams: Beam[]
  private readonly holes: Marks
  private readonly scorches: Marks
  // Always in the scene: adding a light later would recompile every material.
  private readonly light = new THREE.PointLight('#ffffff', 0, 14, 2)
  private lightLeft = 0
  private lightLife = 1
  private lightPeak = 0
  private readonly arc = new ArcBeam()
  private arcLeft = 0
  private arcEnd: THREE.Vector3 | null = null
  private arcDistance = 1
  private readonly remoteArcs = new Map<string, RemoteArc>()
  private readonly projectileShapes: Partial<
    Record<WeaponId, readonly [THREE.BufferGeometry, THREE.Material][]>
  >
  /** Models of each weapon, reused from one projectile to the next. */
  private readonly projectiles = new Map<WeaponId, THREE.Group[]>()
  /** Offset between the weapon model and the real origin, by projectile id. */
  private readonly offsets = new Map<number, THREE.Vector3>()
  private trailDebt = 0

  setQuality(particles: 'low' | 'high'): void {
    // Flames tell where a shot hit: only the smoke is thinner.
    this.smoke.thinning = particles === 'high' ? 1 : 3
  }

  constructor(materials: PropMaterials) {
    const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5)
    this.beams = Array.from({ length: BEAMS }, () => {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      )
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.renderOrder = 4
      return { mesh, width: 0, opacity: 0, left: 0, life: 1 }
    })
    const scorch = createScorchTexture()
    this.holes = new Marks(MARKS, scorch, 0.95)
    this.scorches = new Marks(24, scorch, 0.7)
    this.projectileShapes = {
      demolisher: [
        [
          assemble([
            rod(PAINT.red, [0, 0], [-0.16, 0.1], 0.05, 10),
            rod(PAINT.steel, [0, 0], [-0.24, -0.16], 0.05, 10, 0.018),
            rod(PAINT.yellow, [0, 0], [-0.08, -0.05], 0.054, 10),
            rod(PAINT.dark, [0, 0], [0.1, 0.15], 0.04, 10, 0.055),
          ]),
          materials.worldBody,
        ],
        [
          assemble([part(new THREE.CircleGeometry(0.05, 10).translate(0, 0, 0.152), '#ffb060')]),
          materials.glow,
        ],
      ],
      foundry: [
        [
          new THREE.IcosahedronGeometry(0.075, 1).scale(1, 1, 2.6),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.52, 0.05) }),
        ],
      ],
    }
    // Fire shines through smoke, never the other way round.
    this.smoke.points.renderOrder = 3
    this.group.add(
      ...this.beams.map((b) => b.mesh),
      this.fire.points,
      this.smoke.points,
      this.holes.mesh,
      this.scorches.mesh,
      this.light,
      this.arc.mesh,
    )
  }

  /** Makes one of everything visible at `at`, see Renderer.warmUp. */
  showEverything(at: THREE.Vector3): void {
    const normal = { x: 0, y: 1, z: 0 }
    this.explode(at, normal)
    for (const weapon of ['lancer', 'arc9'] as const)
      this.drawShot(weapon, at, [{ end: at.clone().addScalar(3), normal }])
  }

  clear(): void {
    this.holes.clear()
    this.scorches.clear()
    this.offsets.clear()
    this.arcLeft = 0
    for (const { beam } of this.remoteArcs.values()) {
      this.group.remove(beam.mesh)
      beam.mesh.geometry.dispose()
      beam.mesh.material.dispose()
    }
    this.remoteArcs.clear()
  }

  /** `muzzle` is the visible end of the weapon, in world space. */
  handle(event: CombatEvent, muzzle: THREE.Vector3): void {
    if (event.type === 'fired') {
      this.flash(muzzle, FLASH_COLORS[event.weapon], AUTOMATIC.includes(event.weapon) ? 5 : 14, 0.07)
      if (event.weapon === 'demolisher' || event.weapon === 'breacher') this.muzzleSmoke(muzzle)
    } else if (event.type === 'shot') {
      this.drawShot(event.weapon, muzzle, event.impacts)
    } else if (event.type === 'explosion') {
      if (event.weapon === 'foundry') this.splash(event.position, event.normal)
      else this.explode(event.position, event.normal)
    }
  }

  /** Shot of someone else, whose visible weapon ends at `muzzle`. */
  handleRemote({ shooter, weapon, origin, impacts, projectile }: RemoteShot, muzzle: THREE.Vector3): void {
    this.flash(muzzle, FLASH_COLORS[weapon], AUTOMATIC.includes(weapon) ? 5 : 14, 0.07)
    const color = new THREE.Color(FLASH_COLORS[weapon]).multiplyScalar(2)
    this.fire.emit({ position: muzzle, color, opacity: 0.8, size: [0.3, 0.12], life: 0.06 })
    if (projectile) this.offsets.set(projectile.id, sideways(muzzle, origin, projectile.direction))
    if (weapon !== 'arc9') {
      this.drawShot(weapon, muzzle, impacts)
      return
    }
    const to = new THREE.Vector3().copy(impacts[0]?.end ?? origin)
    const arc = this.remoteArcs.get(shooter) ?? { beam: new ArcBeam(), left: 0, from: muzzle, to }
    this.remoteArcs.set(shooter, Object.assign(arc, { left: ARC_HOLD, from: muzzle, to }))
    this.group.add(arc.beam.mesh)
    this.impact(to, muzzle.clone().sub(to).normalize(), weapon)
  }

  /** Debris of a destroyed target standing on `feet`. */
  shatter(feet: Vec3, push: Vec3): void {
    for (let i = 0; i < 46; i++) {
      const position = { x: feet.x + spread(0.3), y: feet.y + Math.random() * 1.7, z: feet.z + spread(0.3) }
      const hot = i % 3 === 0
      ;(hot ? this.fire : this.smoke).emit({
        position,
        velocity: {
          x: push.x * 0.5 + spread(3.2),
          y: Math.random() * 4 + push.y * 0.3,
          z: push.z * 0.5 + spread(3.2),
        },
        color: hot ? EMBER : DUST,
        opacity: hot ? 1 : 0.8,
        size: hot ? [0.07, 0.01] : [0.16, 0.1],
        life: 0.5 + Math.random() * 0.5,
        gravity: 14,
        drag: 0.6,
      })
    }
  }

  update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    pixelHeight: number,
    projectiles: readonly Projectile[],
    /** Seconds to subtract from projectile positions, for interpolation between ticks. */
    behind: number,
    muzzle: THREE.Vector3,
  ): void {
    this.updateProjectiles(dt, projectiles, behind, muzzle, camera)
    this.updateArc(dt, camera, muzzle)
    for (const arc of this.remoteArcs.values()) {
      arc.left -= dt
      arc.beam.mesh.visible = arc.left > 0
      if (arc.left > 0) arc.beam.stretch(dt, arc.from, arc.to, camera.position)
    }
    for (const beam of this.beams) {
      if (beam.left <= 0) continue
      beam.left -= dt
      beam.mesh.visible = beam.left > 0
      const strength = Math.max(0, beam.left / beam.life)
      beam.mesh.material.opacity = beam.opacity * strength
      beam.mesh.scale.x = beam.mesh.scale.y = beam.width * (0.4 + 0.6 * strength)
    }
    this.lightLeft = Math.max(0, this.lightLeft - dt)
    this.light.intensity = this.lightPeak * (this.lightLeft / this.lightLife) ** 2
    const scale = pixelHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))
    this.fire.update(dt, scale)
    this.smoke.update(dt, scale)
  }

  private updateArc(dt: number, camera: THREE.PerspectiveCamera, muzzle: THREE.Vector3): void {
    if (this.arcEnd) this.arcDistance = this.arcEnd.distanceTo(camera.position)
    this.arcEnd = null
    this.arcLeft -= dt
    this.arc.mesh.visible = this.arcLeft > 0
    if (!this.arc.mesh.visible) return
    // Between two discharges the beam keeps following the crosshair.
    const end = camera.getWorldDirection(new THREE.Vector3())
    end.multiplyScalar(this.arcDistance).add(camera.position)
    this.arc.stretch(dt, muzzle, end, camera.position)
  }

  private updateProjectiles(
    dt: number,
    projectiles: readonly Projectile[],
    behind: number,
    muzzle: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
  ): void {
    this.trailDebt += dt
    const puffs = Math.min(4, Math.floor(this.trailDebt / TRAIL_SECONDS))
    this.trailDebt %= TRAIL_SECONDS
    const seen = new Set<number>()
    const used = new Map<WeaponId, number>()
    for (const { id, weapon, position, direction, speed, age } of projectiles) {
      seen.add(id)
      let offset = this.offsets.get(id)
      if (!offset) {
        offset = sideways(muzzle, camera.position, direction)
        this.offsets.set(id, offset)
      }
      const index = used.get(weapon) ?? 0
      used.set(weapon, index + 1)
      const model = this.projectiles.get(weapon)?.[index] ?? this.createProjectile(weapon)
      model.visible = true
      model.position
        .copy(position)
        .addScaledVector(direction, -speed * behind)
        .addScaledVector(offset, Math.max(0, 1 - age / MUZZLE_BLEND))
      model.quaternion.setFromUnitVectors(FORWARD, new THREE.Vector3().copy(direction).negate())
      model.rotateZ(age * 9)
      const tail = model.position.clone().addScaledVector(direction, -0.18)
      for (let i = 0; i < puffs; i++) {
        const at = tail.clone().addScaledVector(direction, (-speed * dt * i) / puffs)
        if (weapon === 'foundry') {
          this.fire.emit({ position: at, color: MOLTEN, opacity: 0.35, size: [0.22, 0.04], life: 0.12 })
          continue
        }
        this.smoke.emit({
          position: at,
          velocity: { x: spread(0.25), y: 0.25 + spread(0.2), z: spread(0.25) },
          color: SMOKE,
          opacity: 0.4,
          size: [0.12, 0.6],
          life: 0.7,
        })
        this.fire.emit({ position: at, color: FIRE, opacity: 0.9, size: [0.2, 0.05], life: 0.09 })
      }
    }
    for (const [weapon, models] of this.projectiles) {
      for (let i = used.get(weapon) ?? 0; i < models.length; i++) models[i]!.visible = false
    }
    for (const id of this.offsets.keys()) if (!seen.has(id)) this.offsets.delete(id)
  }

  private createProjectile(weapon: WeaponId): THREE.Group {
    const model = new THREE.Group()
    const shapes = this.projectileShapes[weapon] ?? []
    model.add(...shapes.map(([geometry, material]) => new THREE.Mesh(geometry, material)))
    this.projectiles.set(weapon, [...(this.projectiles.get(weapon) ?? []), model])
    this.group.add(model)
    return model
  }

  private drawShot(weapon: WeaponId, from: THREE.Vector3, impacts: readonly Impact[]): void {
    impacts.forEach(({ end, normal }, i) => {
      const to = new THREE.Vector3().copy(end)
      if (weapon === 'arc9') {
        this.arcEnd = to
        this.arcLeft = ARC_HOLD
      } else if (weapon === 'lancer') this.drawLance(from, to)
      else if (from.distanceTo(to) > 2 && i % 2 === 0) this.drawTracer(from, to)
      const away = normal ?? from.clone().sub(to).normalize()
      this.impact(to, away, weapon)
      // The ARC-9 discharges so often that one mark out of five is enough.
      if (normal && (weapon !== 'arc9' || Math.random() < 0.2)) this.holes.add(to, normal, HOLE_SIZES[weapon])
    })
  }

  private drawLance(from: THREE.Vector3, to: THREE.Vector3): void {
    this.beam(from, to, COLD_SPARK, 0.022, 1, 0.45)
    this.beam(from, to, COLD, 0.11, 0.45, 0.8)
    const direction = to.clone().sub(from).normalize()
    const distance = from.distanceTo(to)
    for (let d = 0.6; d < distance && d < 60; d += 0.45) {
      this.fire.emit({
        position: from.clone().addScaledVector(direction, d),
        velocity: { x: spread(0.35), y: spread(0.35), z: spread(0.35) },
        color: COLD,
        opacity: 0.7,
        size: [0.09, 0.02],
        life: 0.5 + Math.random() * 0.5,
      })
    }
    this.flash(to, FLASH_COLORS.lancer, 10, 0.16)
  }

  /** Only a streak in the middle of the path, so that automatic fire never hides the target. */
  private drawTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const near = from.clone().lerp(to, Math.min(0.5, 1.2 / from.distanceTo(to)))
    const far = from.clone().lerp(to, 0.35 + Math.random() * 0.6)
    this.beam(near, far, SPARK, 0.012, 0.5, 0.05)
  }

  private muzzleSmoke(muzzle: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) {
      this.smoke.emit({
        position: muzzle,
        velocity: { x: spread(0.7), y: 0.3 + spread(0.5), z: spread(0.7) },
        color: DUST,
        opacity: 0.22,
        size: [0.1, 0.7],
        life: 0.5 + Math.random() * 0.4,
        drag: 2,
      })
    }
  }

  private impact(at: THREE.Vector3, away: Vec3, weapon: WeaponId): void {
    const strong = weapon === 'lancer'
    const color = strong ? COLD_SPARK : weapon === 'arc9' ? ARC_SPARK : SPARK
    const sparks = strong ? 26 : weapon === 'riveter' ? 6 : 3
    for (let i = 0; i < sparks; i++) {
      const speed = 2 + Math.random() * (strong ? 7 : 4)
      this.fire.emit({
        position: at,
        velocity: {
          x: away.x * speed + spread(2.4),
          y: away.y * speed + spread(2.4) + 1,
          z: away.z * speed + spread(2.4),
        },
        color,
        opacity: 1,
        size: [strong ? 0.06 : 0.04, 0.01],
        life: 0.18 + Math.random() * 0.25,
        gravity: 12,
      })
    }
    if (weapon === 'arc9') {
      this.fire.emit({ position: at, color: ARC_SPARK, opacity: 0.5, size: [0.35, 0.1], life: 0.06 })
      return
    }
    this.smoke.emit({
      position: at,
      velocity: { x: away.x * 0.8, y: away.y * 0.8 + 0.3, z: away.z * 0.8 },
      color: DUST,
      opacity: 0.35,
      size: [0.06, strong ? 0.8 : 0.3],
      life: 0.5,
      drag: 2,
    })
  }

  /** Molten metal of the FOUNDRY hitting something. */
  private splash(at: Vec3, normal: Vec3 | null): void {
    const out = normal ?? { x: 0, y: 0.3, z: 0 }
    this.flash({ x: at.x + out.x * 0.5, y: at.y + out.y * 0.5, z: at.z + out.z * 0.5 }, '#ffb030', 9, 0.14)
    this.fire.emit({ position: at, color: MOLTEN, opacity: 0.8, size: [0.5, 1.3], life: 0.12 })
    for (let i = 0; i < 9; i++) {
      this.fire.emit({
        position: at,
        velocity: {
          x: out.x * 3 + spread(3.4),
          y: out.y * 3 + spread(2.6) + 1.4,
          z: out.z * 3 + spread(3.4),
        },
        color: i % 2 ? MOLTEN : FIRE_HOT,
        opacity: 1,
        size: [0.1, 0.03],
        life: 0.3 + Math.random() * 0.35,
        gravity: 13,
      })
    }
    this.smoke.emit({
      position: at,
      velocity: { x: out.x, y: out.y + 0.6, z: out.z },
      color: SMOKE,
      opacity: 0.3,
      size: [0.2, 0.9],
      life: 0.6,
      drag: 2,
    })
    if (normal) this.holes.add(at, normal, 0.42)
  }

  private explode(at: Vec3, normal: Vec3 | null): void {
    const out = normal ?? { x: 0, y: 0.3, z: 0 }
    // Lit from a distance, otherwise the wall itself burns out.
    this.flash({ x: at.x + out.x, y: at.y + out.y, z: at.z + out.z }, '#ff7a2a', 34, 0.32)
    this.fire.emit({ position: at, color: FIRE_HOT, opacity: 0.9, size: [2.6, 5.5], life: 0.14 })
    for (let i = 0; i < 26; i++) {
      this.fire.emit({
        position: { x: at.x + spread(0.3), y: at.y + spread(0.3), z: at.z + spread(0.3) },
        velocity: { x: out.x * 6 + spread(9), y: out.y * 6 + spread(8) + 1.5, z: out.z * 6 + spread(9) },
        color: i % 3 ? FIRE : FIRE_HOT,
        opacity: 0.65,
        size: [0.7, 2.1],
        life: 0.25 + Math.random() * 0.3,
        drag: 5,
      })
    }
    for (let i = 0; i < 12; i++) {
      this.smoke.emit({
        position: { x: at.x + spread(0.5), y: at.y + spread(0.5), z: at.z + spread(0.5) },
        velocity: { x: out.x * 3 + spread(4), y: out.y * 2 + Math.random() * 3, z: out.z * 3 + spread(4) },
        color: SMOKE,
        opacity: 0.5,
        size: [0.8, 2.6],
        life: 0.9 + Math.random() * 0.6,
        drag: 2.2,
      })
    }
    for (let i = 0; i < 34; i++) {
      const speed = 3 + Math.random() * 7
      this.fire.emit({
        position: at,
        velocity: {
          x: out.x * speed + spread(7),
          y: out.y * speed + spread(7) + 1.5,
          z: out.z * speed + spread(7),
        },
        color: EMBER,
        opacity: 1,
        size: [0.08, 0.02],
        life: 0.4 + Math.random() * 0.5,
        gravity: 14,
      })
    }
    if (normal) this.scorches.add(at, normal, 1.7)
  }

  private flash(at: Vec3, color: string, intensity: number, seconds: number): void {
    // A weak flash never cuts a stronger one short.
    if (this.light.intensity > intensity) return
    this.light.position.copy(at)
    this.light.color.set(color)
    this.lightPeak = intensity
    this.lightLeft = this.lightLife = seconds
  }

  private beam(
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: THREE.Color,
    width: number,
    opacity: number,
    life: number,
  ): void {
    const beam = this.beams.reduce((a, b) => (b.left < a.left ? b : a))
    Object.assign(beam, { width, opacity, left: life, life })
    beam.mesh.material.color.copy(color)
    beam.mesh.position.copy(from)
    beam.mesh.quaternion.setFromUnitVectors(FORWARD, to.clone().sub(from).normalize())
    beam.mesh.scale.set(width, width, from.distanceTo(to))
    beam.mesh.visible = true
  }
}

/** Burn marks on the walls, drawn in one call. The oldest are replaced first. */
class Marks {
  readonly mesh: THREE.InstancedMesh
  private readonly places: ChangingValues<THREE.InstancedBufferAttribute>
  private next = 0

  constructor(capacity: number, map: THREE.Texture, opacity: number) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: '#070605',
        map,
        opacity,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
      capacity,
    )
    this.mesh.count = 0
    this.places = new ChangingValues(this.mesh.instanceMatrix)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
  }

  add(at: Vec3, normal: Vec3, size: number): void {
    const capacity = this.mesh.instanceMatrix.count
    const rotation = new THREE.Quaternion().setFromUnitVectors(FORWARD, new THREE.Vector3().copy(normal))
    rotation.multiply(new THREE.Quaternion().setFromAxisAngle(FORWARD, Math.random() * Math.PI * 2))
    const position = new THREE.Vector3().copy(at).addScaledVector(normal, 0.004)
    this.mesh.setMatrixAt(
      this.next,
      new THREE.Matrix4().compose(position, rotation, new THREE.Vector3(size, size, 1)),
    )
    this.mesh.instanceMatrix = this.places.next()
    this.next = (this.next + 1) % capacity
    this.mesh.count = Math.max(this.mesh.count, this.next === 0 ? capacity : this.next)
  }

  clear(): void {
    this.mesh.count = 0
    this.next = 0
  }
}
