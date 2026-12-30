import {
  DEFAULT_MOVEMENT,
  distanceToBody,
  vec3,
  WEAPONS,
  type CollisionWorld,
  type Impact,
  type OperatorId,
  type Team,
  type Vec3,
  type WeaponId,
} from '@brutal-shift/shared'
import * as THREE from 'three'
import type { RemotePlayer } from '../networking/roomView.ts'
import { OperatorFall } from './operatorFall.ts'
import { OperatorPose } from './operatorPose.ts'
import { type Arsenal, type WeaponModel } from './weaponModels.ts'

/** One per seat. Far enough from each other, and from the colors of the arena, to tell players apart. */
export const PLAYER_COLORS = [
  '#ff5a2a',
  '#3fc8ff',
  '#b6f02c',
  '#ff4fa8',
  '#ffd23a',
  '#8f7bff',
  '#35f0a4',
  '#ffffff',
  '#ff9c5a',
  '#4f7dff',
  '#d23cff',
  '#a8d8c8',
] as const

/** In the order of TEAMS. */
export const TEAM_COLORS = ['#ff6a26', '#3fc8ff'] as const

export const colorOf = ({ seat, team }: { seat: number; team: Team | null }): string =>
  team === null ? PLAYER_COLORS[seat % PLAYER_COLORS.length]! : TEAM_COLORS[team]

const TAG_HEIGHT = 0.2
const UP = new THREE.Vector3(0, 1, 0)
/** Between the end of a shot and the body it stopped at, meters. */
const TOUCH = 0.05
/** Speed given by a hit that moves a body as much as it can be, m/s. A single rivet is still visible. */
const STRONGEST_KNOCK = 6
const WEAKEST = 0.16
/** Seconds during which the last hit tells where to fall. */
const HIT_MEMORY = 0.4
/** Bodies on the floor are drawn like everyone else. */
const MAX_BODIES = 4
const LYING_SECONDS = 2.5
/** Then bodies sink through the floor. */
const SINKING = { seconds: 0.9, speed: 0.6 }
/** From the feet to the top of the head of someone lying, meters. */
const BODY_LENGTH = 1.4
/** A room says at once who dies, but shows them alive until its next snapshot. Shorter than any respawn delay. */
const LATE_SECONDS = 0.25

interface PlayerModel {
  root: THREE.Group
  pose: OperatorPose
  tag: THREE.Sprite
  color: string
  label: string
  weapon: WeaponModel
  held: WeaponId
  velocity: Vec3
  /** Horizontal direction of the last hit, and seconds since. */
  hit: { direction: THREE.Vector3; age: number }
}

/** Someone who has just died. */
interface FallenBody {
  id: string
  model: PlayerModel
  fall: OperatorFall
  age: number
  /** Height of the floor where it ends up, and how the body lies on it. */
  floor: number
  tilt: THREE.Quaternion
  facing: THREE.Quaternion
  /** Horizontal, m/s. */
  slide: THREE.Vector3
  speed: number
}

/** The other players of a room: operators in heavy suits, 1.8 m tall like their collision shape. */
export class RemotePlayers {
  readonly group = new THREE.Group()
  private readonly arsenal: Arsenal
  private readonly models = new Map<string, PlayerModel>()
  private bodies: FallenBody[] = []

  constructor(arsenal: Arsenal) {
    this.arsenal = arsenal
  }

  update(dt: number, players: readonly RemotePlayer[]): void {
    this.updateBodies(dt)
    for (const player of players) {
      if (this.bodies.some(({ id, age }) => id === player.id && age < LATE_SECONDS)) continue
      const label = player.connected ? player.name : `${player.name} / NO SIGNAL`
      const color = colorOf(player)
      let model = this.models.get(player.id)
      if (model && model.color !== color) {
        this.dispose(model)
        this.models.delete(player.id)
        model = undefined
      }
      if (!model) {
        model = this.create(player.operator, color)
        this.models.set(player.id, model)
        this.group.add(model.root)
      }
      if (model.label !== label) {
        model.label = label
        writeTag(model.tag, label, color)
      }
      if (model.held !== player.weapon) {
        model.weapon.group.removeFromParent()
        model.weapon = this.arsenal.create(player.weapon, 'far')
        model.pose.hold(model.weapon)
        model.held = player.weapon
      }
      const { position, yaw, velocity } = player.pose
      model.velocity = velocity
      model.hit.age += dt
      model.root.position.set(position.x, position.y, position.z)
      model.root.rotation.y = yaw
      model.pose.update(dt, player.pose, model.weapon, player.connected)
    }
    for (const [id, model] of this.models) {
      if (players.some((player) => player.id === id)) continue
      this.dispose(model)
      this.models.delete(id)
    }
  }

  clear(): void {
    this.update(0, [])
    for (const { model } of this.bodies) this.dispose(model)
    this.bodies = []
  }

  /** Shakes whoever stopped an instant shot. */
  shoot(weapon: WeaponId, from: Vec3, impacts: readonly Impact[]): void {
    const { knockback } = WEAPONS[weapon]
    for (const { end, normal } of impacts) {
      if (normal) continue
      const model = [...this.models.values()].find(({ root }) => distanceTo(root, end) < TOUCH)
      if (model) strike(model, away.set(end.x - from.x, 0, end.z - from.z), knockback / STRONGEST_KNOCK)
    }
  }

  /** Shakes everyone around an explosion. shortcut: also through walls, use the level if it ever shows. */
  blast(weapon: WeaponId, at: Vec3): void {
    const { fire, knockback } = WEAPONS[weapon]
    if (fire.mode !== 'projectile') return
    for (const model of this.models.values()) {
      const { x, z } = model.root.position
      const share = 1 - Math.max(0, distanceTo(model.root, at)) / fire.splashRadius
      if (share > 0) strike(model, away.set(x - at.x, 0, z - at.z), (knockback / STRONGEST_KNOCK) * share)
    }
  }

  /** Leaves the body of someone displayed, pushed away from `from` unless a hit has just said otherwise. */
  fall(id: string, from: Vec3 | null, world: CollisionWorld): void {
    const model = this.models.get(id)
    if (!model) return
    this.models.delete(id)
    const { root, velocity, hit, tag } = model
    const { position } = root
    const push = new THREE.Vector3()
    if (hit.age < HIT_MEMORY) push.copy(hit.direction)
    else if (from) push.set(position.x - from.x, 0, position.z - from.z).normalize()
    push.multiplyScalar(5).add(away.set(velocity.x, 0, velocity.z).multiplyScalar(0.6))
    // Someone standing still in an accident falls backward.
    if (push.length() < 0.5) push.set(0, 0, 1).applyQuaternion(root.quaternion)
    const { direction, room } = clearestWay(world, position, push)
    // Slows down by itself: it covers a quarter of its speed.
    const slide = direction.clone().multiplyScalar(Math.min(push.length() / 4, room - BODY_LENGTH) * 4)
    const end = { x: position.x + slide.x / 4, y: position.y + 0.5, z: position.z + slide.z / 4 }
    const floor = world.castRay(end, { x: 0, y: -1, z: 0 }, 60)
    if (!floor) {
      this.dispose(model)
      return
    }
    tag.visible = false
    this.arsenal.turnOff(root)
    direction.applyQuaternion(root.quaternion.clone().invert())
    this.bodies.push({
      id,
      model,
      fall: new OperatorFall(model.pose, direction),
      age: 0,
      floor: end.y - floor.distance,
      tilt: new THREE.Quaternion().setFromUnitVectors(UP, away.copy(floor.normal)),
      facing: root.quaternion.clone(),
      slide,
      speed: Math.min(4, velocity.y),
    })
    if (this.bodies.length > MAX_BODIES) this.dispose(this.bodies.shift()!.model)
  }

  private updateBodies(dt: number): void {
    for (const body of this.bodies) {
      const { model, fall, floor, slide, tilt, facing } = body
      const { position, quaternion } = model.root
      body.age += dt
      fall.update(dt)
      position.addScaledVector(slide, dt)
      slide.multiplyScalar(Math.exp(-4 * dt))
      if (body.age > LYING_SECONDS) position.y -= SINKING.speed * dt
      else if (position.y > floor) {
        body.speed -= DEFAULT_MOVEMENT.gravity * dt
        position.y = Math.max(floor, position.y + body.speed * dt)
      } else position.y += (floor - position.y) * (1 - Math.exp(-12 * dt))
      quaternion
        .identity()
        .slerp(tilt, Math.min(1, body.age * 2))
        .multiply(facing)
    }
    this.bodies = this.bodies.filter(({ age, model }) => {
      const isLeft = age < LYING_SECONDS + SINKING.seconds
      if (!isLeft) this.dispose(model)
      return isLeft
    })
  }

  private dispose({ root, tag }: PlayerModel): void {
    this.group.remove(root)
    tag.material.map?.dispose()
    tag.material.dispose()
    // Shapes and materials are shared, bones are not.
    root.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose()
    })
  }

  /** End of the weapon of someone displayed, in world space. */
  muzzleOf(id: string): THREE.Vector3 | null {
    const model = this.models.get(id)
    if (!model) return null
    const { group, muzzle } = model.weapon
    group.updateWorldMatrix(true, false)
    return group.localToWorld(muzzle.clone())
  }

  /** Feet of someone displayed. */
  positionOf(id: string): THREE.Vector3 | null {
    return this.models.get(id)?.root.position.clone() ?? null
  }

  private create(operator: OperatorId, color: string): PlayerModel {
    const root = this.arsenal.createOperator(operator, color)
    const pose = new OperatorPose(root)
    const weapon = this.arsenal.create('riveter', 'far')
    pose.hold(weapon)
    const tag = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }),
    )
    tag.position.y = 2.08
    tag.renderOrder = 5
    root.add(pose.aim, tag)
    const hit = { direction: new THREE.Vector3(), age: Infinity }
    return {
      root,
      pose,
      tag,
      color,
      label: '',
      weapon,
      held: 'riveter',
      velocity: vec3(),
      hit,
    }
  }
}

const distanceTo = ({ position }: THREE.Object3D, point: Vec3): number =>
  distanceToBody(point, { feet: position, height: DEFAULT_MOVEMENT.height, radius: DEFAULT_MOVEMENT.radius })

/** `direction` is horizontal, in the world. A `strength` of 1 or more is as strong as it gets. */
function strike({ root, pose, hit }: PlayerModel, direction: THREE.Vector3, strength: number): void {
  hit.direction.copy(direction).normalize()
  hit.age = 0
  const share = Math.min(1, WEAKEST + strength)
  const { x, z } = direction.copy(hit.direction).applyQuaternion(inverse.copy(root.quaternion).invert())
  pose.strike(x * share, -z * share)
}

/** Where a body has the most room to fall: the way it is pushed, unless a wall is too close. */
function clearestWay(
  world: CollisionWorld,
  feet: Vec3,
  push: THREE.Vector3,
): { direction: THREE.Vector3; room: number } {
  const from = { x: feet.x, y: feet.y + 0.6, z: feet.z }
  let best = { direction: new THREE.Vector3(), room: -1 }
  for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const direction = push.clone().normalize().applyAxisAngle(UP, turn)
    const room = world.castRay(from, direction, 4)?.distance ?? 4
    if (room > best.room) best = { direction, room }
    if (room > BODY_LENGTH) break
  }
  return best
}

// Reused for every hit.
const away = new THREE.Vector3()
const inverse = new THREE.Quaternion()

/** Name above the head, hidden by walls like the player. */
function writeTag(sprite: THREE.Sprite, text: string, color: string): void {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')!
  const font = `600 40px 'IBM Plex Mono', monospace`
  context.font = font
  canvas.width = Math.ceil(context.measureText(text).width) + 36
  canvas.height = 60
  context.fillStyle = 'rgb(11 12 13 / 72%)'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = color
  context.fillRect(0, 0, 6, canvas.height)
  context.font = font
  context.textBaseline = 'middle'
  context.fillText(text, 22, canvas.height / 2 + 2)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  sprite.material.map?.dispose()
  sprite.material.map = texture
  sprite.material.needsUpdate = true
  sprite.scale.set((TAG_HEIGHT * canvas.width) / canvas.height, TAG_HEIGHT, 1)
}
