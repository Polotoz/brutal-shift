import type { Team, WeaponId } from '@brutal-shift/shared'
import * as THREE from 'three'
import type { RemotePlayer } from '../networking/roomView.ts'
import { OperatorPose } from './operatorPose.ts'
import { OPERATORS, type Arsenal, type WeaponModel } from './weaponModels.ts'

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

interface PlayerModel {
  root: THREE.Group
  pose: OperatorPose
  tag: THREE.Sprite
  color: string
  label: string
  weapon: WeaponModel
  held: WeaponId
}

/** The other players of a room: operators in heavy suits, 1.8 m tall like their collision shape. */
export class RemotePlayers {
  readonly group = new THREE.Group()
  private readonly arsenal: Arsenal
  private readonly models = new Map<string, PlayerModel>()

  constructor(arsenal: Arsenal) {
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
        model = this.create(player.seat, color)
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
      const { position, yaw } = player.pose
      model.root.position.set(position.x, position.y, position.z)
      model.root.rotation.y = yaw
      model.pose.update(dt, player.pose, model.weapon, player.connected)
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
    // Shapes and materials are shared, bones are not.
    root.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose()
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

  private create(seat: number, color: string): PlayerModel {
    const root = this.arsenal.createOperator(OPERATORS[seat % OPERATORS.length]!, color)
    const pose = new OperatorPose(root)
    const weapon = this.arsenal.create('riveter', 'far')
    pose.hold(weapon)
    const tag = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }),
    )
    tag.position.y = 2.08
    tag.renderOrder = 5
    root.add(pose.aim, tag)
    return { root, pose, tag, color, label: '', weapon, held: 'riveter' }
  }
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
