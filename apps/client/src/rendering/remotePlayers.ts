import { horizontalLength, type Team, type WeaponId } from '@brutal-shift/shared'
import * as THREE from 'three'
import type { RemotePlayer } from '../networking/roomView.ts'
import { assemble, block, PAINT, part, post, profile, rod, solid, type PropMaterials } from './modelKit.ts'
import type { Arsenal, WeaponModel } from './weaponModels.ts'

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

const HIP = 0.86
const SHOULDER = 1.36
const STRIDE = 0.62
/** Distance covered by a full cycle of both legs, meters. */
const CYCLE_METERS = 3.4
const TAG_HEIGHT = 0.2

interface PlayerModel {
  root: THREE.Group
  /** Everything above the hips. */
  torso: THREE.Group
  /** Weapon and arms, which follow the look up and down. */
  aim: THREE.Group
  head: THREE.Group
  legs: [THREE.Mesh, THREE.Mesh]
  tag: THREE.Sprite
  color: string
  label: string
  weapon: WeaponModel
  held: WeaponId
  phase: number
  stride: number
  lean: number
}

/** The other players of a room: heavy industrial suits, 1.8 m tall like their collision shape. */
export class RemotePlayers {
  readonly group = new THREE.Group()
  private readonly materials: PropMaterials
  private readonly arsenal: Arsenal
  private readonly models = new Map<string, PlayerModel>()
  private readonly geometries = createGeometries()

  constructor(materials: PropMaterials, arsenal: Arsenal) {
    this.materials = materials
    this.arsenal = arsenal
  }

  update(dt: number, players: readonly RemotePlayer[]): void {
    for (const player of players) {
      const label = player.connected ? player.name : `${player.name} / NO SIGNAL`
      const color = colorOf(player)
      let model = this.models.get(player.id)
      if (model && model.color !== color) {
        this.remove(player.id, model)
        model = undefined
      }
      if (!model) {
        model = this.create(color)
        this.models.set(player.id, model)
        this.group.add(model.root)
      }
      if (model.label !== label) {
        model.label = label
        writeTag(model.tag, label, color)
      }
      if (model.held !== player.weapon) {
        model.aim.remove(model.weapon.group)
        model.weapon = this.arm(model.aim, player.weapon)
        model.held = player.weapon
      }
      animate(model, player, dt)
    }
    if (this.models.size === players.length) return
    for (const [id, model] of this.models) {
      if (!players.some((player) => player.id === id)) this.remove(id, model)
    }
  }

  private remove(id: string, { root, tag }: PlayerModel): void {
    this.group.remove(root)
    tag.material.map?.dispose()
    tag.material.dispose()
    root.traverse((node) => {
      if (node instanceof THREE.Mesh && node.userData.owned) node.geometry.dispose()
    })
    this.models.delete(id)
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

  private arm(aim: THREE.Group, id: WeaponId): WeaponModel {
    const weapon = this.arsenal.create(id, 'far')
    weapon.group.scale.setScalar(1.15)
    weapon.group.position.set(0.17, -0.2, -0.3)
    aim.add(weapon.group)
    return weapon
  }

  private create(color: string): PlayerModel {
    const { worldBody, glow } = this.materials
    const { torso: torsoBody, head: headBody, arms, leg } = this.geometries
    const marks = (...parts: Parameters<typeof assemble>[0]) => {
      const mesh = new THREE.Mesh(assemble(parts), glow)
      mesh.userData.owned = true
      return mesh
    }

    const head = new THREE.Group()
    head.position.y = SHOULDER + 0.1 - HIP
    head.add(solid(headBody, worldBody), marks(block(color, [-0.1, 0.1], [0.12, 0.17], [-0.166, -0.14])))

    const aim = new THREE.Group()
    aim.position.y = SHOULDER - HIP
    aim.add(solid(arms, worldBody))
    const weapon = this.arm(aim, 'riveter')

    const torso = new THREE.Group()
    torso.position.y = HIP
    torso.add(
      solid(torsoBody, worldBody),
      marks(
        // Chest, back and shoulders: a player can be told apart from every side.
        block(color, [-0.13, 0.13], [0.3, 0.35], [-0.196, -0.17]),
        block(color, [-0.1, 0.1], [0.12, 0.42], [0.294, 0.302]),
        block(color, [-0.352, -0.342], [0.42, 0.56], [-0.09, 0.09]),
        block(color, [0.342, 0.352], [0.42, 0.56], [-0.09, 0.09]),
      ),
      head,
      aim,
    )

    const createLeg = (side: number) => {
      const mesh = solid(leg, worldBody)
      mesh.position.set(side * 0.125, HIP, 0)
      return mesh
    }
    const legs: [THREE.Mesh, THREE.Mesh] = [createLeg(-1), createLeg(1)]
    const tag = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }),
    )
    tag.position.y = 2.08
    tag.renderOrder = 5
    const root = new THREE.Group()
    root.add(torso, ...legs, tag)
    return {
      root,
      torso,
      aim,
      head,
      legs,
      tag,
      color,
      label: '',
      weapon,
      held: 'riveter',
      phase: 0,
      stride: 0,
      lean: 0,
    }
  }
}

function animate(model: PlayerModel, { pose, connected }: RemotePlayer, dt: number): void {
  const { position, velocity, yaw, pitch, grounded } = pose
  const speed = horizontalLength(velocity)
  const ahead = -Math.sin(yaw) * velocity.x - Math.cos(yaw) * velocity.z
  const aside = Math.cos(yaw) * velocity.x - Math.sin(yaw) * velocity.z
  const ease = 1 - Math.exp(-12 * dt)
  model.stride += ((grounded ? Math.min(1, speed / 6) : 0) - model.stride) * ease
  model.lean += (Math.min(1, speed / 14) * 0.22 * (ahead < 0 ? -0.5 : 1) - model.lean) * ease
  // Going backward runs the cycle backward.
  model.phase += ((speed * dt) / CYCLE_METERS) * Math.PI * 2 * (ahead < -0.1 ? -1 : 1)

  const swing = Math.sin(model.phase) * STRIDE * model.stride
  // In the air, one knee forward and the other leg trailing.
  const tuck = grounded ? 0 : 1 - model.stride
  model.legs[0].rotation.x = swing + tuck * 0.55
  model.legs[1].rotation.x = -swing - tuck * 0.35
  // Legs point where the player goes, the torso where the player looks.
  const side = speed > 0.5 ? Math.atan2(aside * Math.sign(ahead || 1), Math.abs(ahead)) : 0
  for (const leg of model.legs) leg.rotation.y = -THREE.MathUtils.clamp(side, -0.9, 0.9) * model.stride

  model.root.position.set(position.x, position.y, position.z)
  model.root.rotation.y = yaw
  model.torso.position.y = HIP + Math.abs(Math.cos(model.phase)) * 0.035 * model.stride - 0.02
  model.torso.rotation.x = -model.lean + (connected ? 0 : -0.3)
  model.head.rotation.x = pitch * 0.7 + model.lean
  model.aim.rotation.x = pitch + model.lean
}

/** Shapes shared by every player. Only the colored marks belong to one of them. */
function createGeometries() {
  return {
    // From the hips.
    torso: assemble([
      block(PAINT.dark, [-0.17, 0.17], [-0.06, 0.08], [-0.12, 0.12]),
      profile(
        PAINT.steel,
        [
          [-0.13, 0.06],
          [-0.18, 0.3],
          [-0.16, 0.52],
          [0.13, 0.55],
          [0.16, 0.3],
          [0.12, 0.06],
        ],
        0.44,
      ),
      // Breathing gear.
      block(PAINT.dark, [-0.15, 0.15], [0.08, 0.5], [0.15, 0.27]),
      post(PAINT.yellow, [-0.075, 0.24], [0.1, 0.46], 0.055, 8),
      post(PAINT.yellow, [0.075, 0.24], [0.1, 0.46], 0.055, 8),
      // Shoulders, then belt pouches.
      block(PAINT.dark, [-0.34, -0.21], [0.4, 0.58], [-0.12, 0.12]),
      block(PAINT.dark, [0.21, 0.34], [0.4, 0.58], [-0.12, 0.12]),
      block(PAINT.yellow, [-0.2, -0.08], [-0.03, 0.07], [-0.16, -0.11]),
      block(PAINT.yellow, [0.08, 0.2], [-0.03, 0.07], [-0.16, -0.11]),
    ]),
    // From the neck.
    head: assemble([
      post(PAINT.dark, [0, 0], [-0.05, 0.05], 0.075, 8),
      part(
        new THREE.CylinderGeometry(0.115, 0.15, 0.2, 8).rotateY(Math.PI / 8).translate(0, 0.14, 0),
        PAINT.white,
      ),
      part(
        new THREE.CylinderGeometry(0.06, 0.115, 0.06, 8).rotateY(Math.PI / 8).translate(0, 0.27, 0),
        PAINT.dark,
      ),
      block(PAINT.dark, [-0.12, 0.12], [0.1, 0.19], [-0.16, -0.1]),
      rod(PAINT.dark, [0, 0.05], [-0.19, -0.08], 0.045, 8),
    ]),
    // From the shoulders, both hands on the weapon.
    arms: assemble([
      ...[
        [
          [0.27, 0.06, 0],
          [0.29, -0.22, -0.06],
        ],
        [
          [0.29, -0.22, -0.06],
          [0.17, -0.25, -0.3],
        ],
        [
          [-0.27, 0.06, 0],
          [-0.24, -0.2, -0.16],
        ],
        [
          [-0.24, -0.2, -0.16],
          [0.12, -0.19, -0.52],
        ],
      ].map(([from, to], i) => limb(i % 2 ? PAINT.dark : PAINT.steel, from!, to!, 0.055)),
    ]),
    // From the hip.
    leg: assemble([
      limb(PAINT.steel, [0, 0, 0], [0, -0.42, -0.03], 0.09),
      block(PAINT.dark, [-0.08, 0.08], [-0.48, -0.36], [-0.12, 0.06]),
      limb(PAINT.dark, [0, -0.42, -0.02], [0, -0.78, 0.02], 0.075),
      block(PAINT.dark, [-0.085, 0.085], [-0.86, -0.74], [-0.2, 0.1]),
    ]),
  }
}

function limb(color: string, from: readonly number[], to: readonly number[], radius: number) {
  const start = new THREE.Vector3().fromArray(from)
  const path = new THREE.Vector3().fromArray(to).sub(start)
  const geometry = new THREE.CylinderGeometry(radius * 0.85, radius, path.length(), 7)
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), path.clone().normalize()),
  )
  return part(geometry.translate(...start.addScaledVector(path, 0.5).toArray()), color)
}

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
