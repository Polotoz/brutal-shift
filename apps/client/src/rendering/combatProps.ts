import {
  ITEMS,
  WEAPON_IDS,
  targetPosition,
  type Combat,
  type CombatEvent,
  type ItemId,
  type Target,
  type WeaponId,
} from '@brutal-shift/shared'
import * as THREE from 'three'
import {
  assemble,
  block,
  PAINT,
  part,
  post,
  profile,
  solid,
  type Part,
  type PropMaterials,
} from './modelKit.ts'
import { WEAPON_GLOW, type Arsenal } from './weaponModels.ts'

interface Shape {
  body: Part[]
  glow: Part[]
}

const GLOW_HEALTH = '#cfe9d8'
const GLOW_ARMOR = '#ffb020'

/** Pressurized canister: the bigger, the more health. */
const canister = (scale: number, color: string): Shape => ({
  body: [
    post(color, [0, 0], [-0.2 * scale, 0.2 * scale], 0.13 * scale, 12),
    post(PAINT.dark, [0, 0], [0.2 * scale, 0.27 * scale], 0.13 * scale, 12, 0.07 * scale),
    post(PAINT.dark, [0, 0], [-0.27 * scale, -0.2 * scale], 0.07 * scale, 12, 0.13 * scale),
    post(PAINT.steel, [0, 0], [0.27 * scale, 0.32 * scale], 0.035 * scale, 8),
  ],
  glow: [
    post(GLOW_HEALTH, [0, 0], [-0.09 * scale, -0.05 * scale], 0.136 * scale, 12),
    post(GLOW_HEALTH, [0, 0], [0.05 * scale, 0.09 * scale], 0.136 * scale, 12),
  ],
})

/** Folded breastplate. */
const plate = (scale: number, color: string): Shape => {
  const side = (sign: number): Part => {
    const shape = new THREE.Shape(
      [
        [0, -0.26],
        [0.2, -0.16],
        [0.24, 0.14],
        [0.14, 0.24],
        [0, 0.16],
      ].map(([x, y]) => new THREE.Vector2(x! * scale, y! * scale)),
    )
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.05 * scale,
      bevelSize: 0.012,
      bevelThickness: 0.012,
      bevelSegments: 1,
    }).rotateY(0.45)
    // Mirroring by a half turn keeps the triangles facing outward.
    if (sign < 0) geometry.rotateY(-0.9 + Math.PI).translate(0, 0, 0.05 * scale)
    return part(geometry, color)
  }
  return {
    body: [side(1), side(-1)],
    glow: [
      block(GLOW_ARMOR, [-0.02 * scale, 0.02 * scale], [-0.14 * scale, 0.1 * scale], [-0.02, 0.09 * scale]),
    ],
  }
}

const crate = (glow: string): Shape => ({
  body: [
    block(PAINT.dark, [-0.2, 0.2], [-0.13, 0.13], [-0.13, 0.13]),
    block(PAINT.steel, [-0.215, -0.17], [-0.145, 0.145], [-0.145, 0.145]),
    block(PAINT.steel, [0.17, 0.215], [-0.145, 0.145], [-0.145, 0.145]),
    block(PAINT.steel, [-0.06, 0.06], [0.13, 0.155], [-0.05, 0.05]),
  ],
  glow: [block(glow, [-0.15, 0.15], [-0.025, 0.025], [-0.134, 0.134])],
})

const ITEM_SHAPES: Record<Exclude<ItemId, WeaponId>, () => Shape> = {
  healthSmall: () => canister(0.6, PAINT.white),
  healthMedium: () => canister(1, PAINT.white),
  healthLarge: () => canister(1.4, PAINT.white),
  overcharge: () => canister(1.8, PAINT.red),
  armorShard: () => plate(0.7, PAINT.yellow),
  armorLight: () => plate(1, PAINT.yellow),
  armorHeavy: () => plate(1.4, PAINT.red),
  riveterAmmo: () => crate(WEAPON_GLOW.riveter),
  demolisherAmmo: () => crate(WEAPON_GLOW.demolisher),
  lancerAmmo: () => crate(WEAPON_GLOW.lancer),
  breacherAmmo: () => crate(WEAPON_GLOW.breacher),
  arc9Ammo: () => crate(WEAPON_GLOW.arc9),
  foundryAmmo: () => crate(WEAPON_GLOW.foundry),
}

const isWeapon = (id: ItemId): id is Extract<ItemId, WeaponId> =>
  (WEAPON_IDS as readonly string[]).includes(id)

const itemColor = (id: ItemId): string => {
  const item = ITEMS[id]
  if (item.type === 'health') return GLOW_HEALTH
  return item.type === 'armor' ? GLOW_ARMOR : WEAPON_GLOW[item.weapon]
}

/** Practice dummy on a sliding base, as tall and wide as a player. */
function targetShape(): Shape {
  const disc = (color: string, radius: number, z: number): Part[] =>
    [1, -1].map((side) =>
      part(
        new THREE.CylinderGeometry(radius, radius, 0.02, 20)
          .rotateX(Math.PI / 2)
          .translate(0, 1.06, side * z),
        color,
      ),
    )
  return {
    body: [
      post(PAINT.dark, [0, 0], [0, 0.09], 0.4, 12, 0.34),
      post(PAINT.yellow, [0, 0], [0.09, 0.13], 0.31, 12),
      post(PAINT.steel, [0, 0], [0.13, 0.66], 0.055, 10),
      block(PAINT.steel, [-0.16, 0.16], [0.56, 0.66], [-0.07, 0.07]),
      profile(
        PAINT.white,
        [
          [-0.13, 0.66],
          [-0.17, 1.08],
          [-0.12, 1.38],
          [0.12, 1.38],
          [0.17, 1.08],
          [0.13, 0.66],
        ],
        0.56,
      ),
      block(PAINT.dark, [-0.36, -0.27], [1.0, 1.36], [-0.1, 0.1]),
      block(PAINT.dark, [0.27, 0.36], [1.0, 1.36], [-0.1, 0.1]),
      ...disc(PAINT.red, 0.19, 0.172),
      ...disc(PAINT.white, 0.13, 0.177),
      ...disc(PAINT.red, 0.07, 0.182),
      post(PAINT.dark, [0, 0], [1.38, 1.48], 0.06, 10),
      post(PAINT.steel, [0, 0], [1.48, 1.74], 0.15, 10, 0.13),
      post(PAINT.dark, [0, 0], [1.74, 1.8], 0.13, 10, 0.08),
    ],
    glow: [post('#ff3a24', [0, 0], [1.6, 1.65], 0.152, 10)],
  }
}

interface TargetView {
  target: Target
  tiltX: number
  tiltZ: number
  speedX: number
  speedZ: number
  flash: number
  scale: number
}

/** Training targets and items of the level. */
export class CombatProps {
  readonly group = new THREE.Group()
  private combat: Combat
  private readonly targetBody: THREE.InstancedMesh
  private readonly targetGlow: THREE.InstancedMesh
  private readonly views: TargetView[]
  private readonly itemModels: THREE.Object3D[]
  private readonly markers: THREE.Mesh

  constructor(combat: Combat, materials: PropMaterials, arsenal: Arsenal) {
    this.combat = combat
    const dummy = targetShape()
    const count = combat.targets.length
    this.targetBody = new THREE.InstancedMesh(assemble(dummy.body), materials.worldBody, count)
    this.targetBody.castShadow = true
    this.targetGlow = new THREE.InstancedMesh(assemble(dummy.glow), materials.glow, count)
    for (const mesh of [this.targetBody, this.targetGlow]) {
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
    }
    this.views = combat.targets.map((target, i) => {
      this.targetBody.setColorAt(i, new THREE.Color(1, 1, 1))
      return { target, tiltX: 0, tiltZ: 0, speedX: 0, speedZ: 0, flash: 0, scale: 1 }
    })

    const geometries = new Map<ItemId, Record<keyof Shape, THREE.BufferGeometry>>()
    this.itemModels = combat.items.map(({ spawn }) => {
      const id = spawn.item
      const model = new THREE.Group()
      if (isWeapon(id)) {
        const weapon = arsenal.create(id, 'far').group
        weapon.scale.setScalar(1.35)
        weapon.position.z = 0.2
        weapon.rotation.z = 0.12
        model.add(weapon)
      } else {
        let geometry = geometries.get(id)
        if (!geometry) {
          const shape = ITEM_SHAPES[id]()
          geometry = { body: assemble(shape.body), glow: assemble(shape.glow) }
          geometries.set(id, geometry)
        }
        model.add(solid(geometry.body, materials.worldBody), new THREE.Mesh(geometry.glow, materials.glow))
      }
      this.group.add(model)
      return model
    })
    this.markers = this.createMarkers(materials)
    this.group.add(this.markers)
  }

  /** Follows another combat in the same map. */
  follow(combat: Combat): void {
    this.combat = combat
    this.targetBody.visible = this.targetGlow.visible = combat.targets.length > 0
    // Some modes have no items.
    this.markers.visible = combat.items.length > 0
  }

  /** The materials are shared with everything else. */
  dispose(): void {
    this.group.traverse((node) => {
      if (node instanceof THREE.Mesh) (node.geometry as THREE.BufferGeometry).dispose()
    })
    this.targetBody.dispose()
    this.targetGlow.dispose()
  }

  handle(event: CombatEvent): void {
    if (event.type !== 'targetHit' && event.type !== 'targetReturned') return
    const view = this.views[this.combat.targets.indexOf(event.target)]!
    if (event.type === 'targetReturned') {
      Object.assign(view, { tiltX: 0, tiltZ: 0, speedX: 0, speedZ: 0, flash: 0, scale: 0 })
      return
    }
    view.flash = 1
    view.speedX += event.knockback.z * 0.7
    view.speedZ -= event.knockback.x * 0.7
  }

  /** `behind` is the time between the displayed moment and the last tick. */
  update(dt: number, seconds: number, behind: number): void {
    const matrix = new THREE.Matrix4()
    const rotation = new THREE.Quaternion()
    const color = new THREE.Color()
    this.views.forEach((view, i) => {
      // Spring pulling the dummy back upright.
      const step = Math.min(dt, 1 / 30)
      view.speedX += (-view.tiltX * 190 - view.speedX * 9) * step
      view.speedZ += (-view.tiltZ * 190 - view.speedZ * 9) * step
      view.tiltX = THREE.MathUtils.clamp(view.tiltX + view.speedX * step, -0.6, 0.6)
      view.tiltZ = THREE.MathUtils.clamp(view.tiltZ + view.speedZ * step, -0.6, 0.6)
      view.flash *= Math.exp(-14 * dt)
      view.scale = view.target.respawnIn > 0 ? 0 : Math.min(1, view.scale + dt * 5)

      const { x, y, z } = targetPosition(view.target.definition, this.combat.time - behind)
      rotation.setFromEuler(new THREE.Euler(view.tiltX, 0, view.tiltZ))
      matrix.compose(new THREE.Vector3(x, y, z), rotation, new THREE.Vector3(1, view.scale, 1))
      this.targetBody.setMatrixAt(i, matrix)
      this.targetGlow.setMatrixAt(i, matrix)
      this.targetBody.setColorAt(i, color.setScalar(1 + view.flash * 3))
    })
    this.targetBody.instanceMatrix.needsUpdate = true
    this.targetGlow.instanceMatrix.needsUpdate = true
    this.targetBody.instanceColor!.needsUpdate = true

    this.itemModels.forEach((model, i) => {
      const item = this.combat.items[i]
      model.visible = item?.respawnIn === 0
      if (!item || !model.visible) return
      const [x, y, z] = item.spawn.position
      model.position.set(x, y + 0.62 + Math.sin(seconds * 2 + i) * 0.05, z)
      model.rotation.y = seconds * 1.4 + i
    })
  }

  /** Lit rings on the floor: they show where items will come back. */
  private createMarkers(materials: PropMaterials): THREE.Mesh {
    const rings = this.combat.items.map(({ spawn }) => {
      const [x, y, z] = spawn.position
      const ring = new THREE.RingGeometry(0.3, 0.34, 24).rotateX(-Math.PI / 2).translate(x, y + 0.02, z)
      return part(ring, itemColor(spawn.item))
    })
    return new THREE.Mesh(assemble(rings), materials.glow)
  }
}
