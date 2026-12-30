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
import { assemble, PAINT, part, type PropMaterials } from './modelKit.ts'
import { ChangingValues } from './changingValues.ts'
import { WEAPON_GLOW, type Arsenal, type PartName, type PropName } from './weaponModels.ts'

const GLOW_HEALTH = '#cfe9d8'
const GLOW_ARMOR = '#ffb020'

/** Model, size, color of its plates. The bigger, the more it gives. */
const SUPPLIES: Record<Exclude<ItemId, WeaponId>, readonly [PropName, number, string]> = {
  healthSmall: ['canister', 0.6, PAINT.white],
  healthMedium: ['canister', 1, PAINT.white],
  healthLarge: ['canister', 1.4, PAINT.white],
  overcharge: ['canister', 1.8, PAINT.red],
  armorShard: ['plate', 0.7, PAINT.yellow],
  armorLight: ['plate', 1, PAINT.yellow],
  armorHeavy: ['plate', 1.4, PAINT.red],
  riveterAmmo: ['crate', 1, PAINT.dark],
  demolisherAmmo: ['crate', 1, PAINT.dark],
  lancerAmmo: ['crate', 1, PAINT.dark],
  breacherAmmo: ['crate', 1, PAINT.dark],
  arc9Ammo: ['crate', 1, PAINT.dark],
  foundryAmmo: ['crate', 1, PAINT.dark],
}

const isWeapon = (id: ItemId): id is Extract<ItemId, WeaponId> =>
  (WEAPON_IDS as readonly string[]).includes(id)

const itemColor = (id: ItemId): string => {
  const item = ITEMS[id]
  if (item.type === 'health') return GLOW_HEALTH
  return item.type === 'armor' ? GLOW_ARMOR : WEAPON_GLOW[item.weapon]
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

/** Many copies of one model, each of its parts drawn at once. */
class Copies {
  readonly group = new THREE.Group()
  readonly parts: {
    name: PartName
    mesh: THREE.InstancedMesh
    /** From the space of its compressed vertices to the one of the model. */
    shape: THREE.Matrix4
    places: ChangingValues<THREE.InstancedBufferAttribute>
  }[]
  private readonly result = new THREE.Matrix4()

  constructor(arsenal: Arsenal, model: PropName, count: number) {
    this.group.visible = count > 0
    this.parts = arsenal.partsOf(model).map((name) => {
      const source = arsenal.part(model, 'far', name)
      const { geometry, material, castShadow, matrix } = source
      source.updateMatrix()
      const mesh = new THREE.InstancedMesh(geometry, material, count)
      mesh.castShadow = castShadow
      mesh.frustumCulled = false
      this.group.add(mesh)
      return { name, mesh, shape: matrix, places: new ChangingValues(mesh.instanceMatrix) }
    })
  }

  place(part: Copies['parts'][number], i: number, matrix: THREE.Matrix4): void {
    this.result.multiplyMatrices(matrix, part.shape).toArray(part.places.values.array, i * 16)
  }

  send(): void {
    for (const { mesh, places } of this.parts) mesh.instanceMatrix = places.next()
  }

  dispose(): void {
    for (const { mesh } of this.parts) mesh.dispose()
  }
}

interface SupplyView {
  copies: Copies
  /** Among the copies. */
  index: number
  size: number
}

/** Height of the bottom of the spring, meters. */
const SPRING = 0.2

/** Training targets and items of the level. */
export class CombatProps {
  readonly group = new THREE.Group()
  private combat: Combat
  private readonly targets: Copies
  private readonly tints: ChangingValues<THREE.InstancedBufferAttribute>
  private readonly views: TargetView[]
  private readonly items: (THREE.Object3D | SupplyView)[]
  private readonly supplies: Copies[]
  private readonly markers: THREE.Mesh

  constructor(combat: Combat, materials: PropMaterials, arsenal: Arsenal) {
    this.combat = combat
    const count = combat.targets.length
    this.tints = new ChangingValues(
      new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3),
    )
    this.targets = new Copies(arsenal, 'target', count)
    this.views = combat.targets.map((target) => {
      return { target, tiltX: 0, tiltZ: 0, speedX: 0, speedZ: 0, flash: 0, scale: 1 }
    })
    const ids = combat.items.map(({ spawn }) => spawn.item)
    const supplies = Map.groupBy(
      ids.filter((id) => !isWeapon(id)),
      (id) => SUPPLIES[id][0],
    )
    const copies = new Map([...supplies].map(([name, all]) => [name, createSupplies(arsenal, name, all)]))
    this.supplies = [...copies.values()]
    const placed = new Map<PropName, number>()
    this.items = ids.map((id) => {
      if (!isWeapon(id)) {
        const [name, size] = SUPPLIES[id]
        const index = placed.get(name) ?? 0
        placed.set(name, index + 1)
        return { copies: copies.get(name)!, index, size }
      }
      const model = new THREE.Group()
      const weapon = arsenal.create(id, 'far').group
      weapon.scale.setScalar(1.35)
      weapon.position.z = 0.2
      weapon.rotation.z = 0.12
      model.add(weapon)
      this.group.add(model)
      return model
    })
    this.markers = this.createMarkers(materials)
    this.group.add(this.targets.group, ...this.supplies.map(({ group }) => group), this.markers)
  }

  /** Follows another combat in the same map. */
  follow(combat: Combat): void {
    this.combat = combat
    this.targets.group.visible = combat.targets.length > 0
    // Some modes have no items.
    for (const visible of [this.markers, ...this.supplies.map(({ group }) => group)])
      visible.visible = combat.items.length > 0
  }

  /** The materials are shared with everything else. */
  dispose(): void {
    this.group.traverse((node) => {
      if (node instanceof THREE.Mesh) (node.geometry as THREE.BufferGeometry).dispose()
    })
    for (const copies of [this.targets, ...this.supplies]) copies.dispose()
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
    if (this.targets.group.visible) this.updateTargets(dt, behind)
    const place = new THREE.Matrix4()
    this.items.forEach((view, i) => {
      const item = this.combat.items[i]
      const isThere = item?.respawnIn === 0
      if (view instanceof THREE.Object3D) view.visible = isThere
      if (!isThere) {
        if (!(view instanceof THREE.Object3D)) this.placeSupply(view, place.makeScale(0, 0, 0))
        return
      }
      const [x, y, z] = item.spawn.position
      const height = y + 0.62 + Math.sin(seconds * 2 + i) * 0.05
      const turn = seconds * 1.4 + i
      if (view instanceof THREE.Object3D) {
        view.position.set(x, height, z)
        view.rotation.y = turn
      } else {
        const { size } = view
        const scale = new THREE.Vector3(size, size, size)
        this.placeSupply(view, place.makeRotationY(turn).scale(scale).setPosition(x, height, z))
      }
    })
    for (const supplies of this.supplies) supplies.send()
  }

  private placeSupply({ copies, index }: SupplyView, place: THREE.Matrix4): void {
    for (const part of copies.parts) copies.place(part, index, place)
  }

  private updateTargets(dt: number, behind: number): void {
    const place = new THREE.Matrix4()
    const swaying = new THREE.Matrix4()
    const down = new THREE.Matrix4().makeTranslation(0, -SPRING, 0)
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
      place.makeScale(1, view.scale, 1).setPosition(x, y, z)
      swaying
        .makeRotationFromEuler(new THREE.Euler(view.tiltX, 0, view.tiltZ))
        .setPosition(0, SPRING, 0)
        .multiply(down)
        .premultiply(place)
      for (const part of this.targets.parts)
        this.targets.place(part, i, part.name === 'body' ? place : swaying)
      const tint = 1 + view.flash * 3
      this.tints.values.setXYZ(i, tint, tint, tint)
    })
    const tints = this.tints.next()
    // The base is not on the spring, and does not flash.
    for (const { name, mesh } of this.targets.parts) if (name !== 'body') mesh.instanceColor = tints
    this.targets.send()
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

/** All the supplies made from one model: painted plates and lamps have the color of what they give. */
function createSupplies(arsenal: Arsenal, model: PropName, ids: Exclude<ItemId, WeaponId>[]): Copies {
  const copies = new Copies(arsenal, model, ids.length)
  for (const { name, mesh } of copies.parts) {
    if (name === 'body') continue
    ids.forEach((id, i) =>
      mesh.setColorAt(i, new THREE.Color(name === 'slide' ? SUPPLIES[id][2] : itemColor(id))),
    )
  }
  return copies
}
