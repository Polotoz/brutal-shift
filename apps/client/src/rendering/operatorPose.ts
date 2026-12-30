import type { Pose } from '@brutal-shift/shared'
import * as THREE from 'three'
import type { WeaponModel } from './weaponModels.ts'

/*
 * Moves the bones of an operator, modelled in art/blender/operators.py. Nothing is recorded: feet follow the ground and
 * hands follow the weapon, whatever the speed, the direction and the weapon. Every bone starts without rotation.
 */

const LIMBS = ['thigh', 'shin', 'foot', 'arm', 'forearm', 'hand'] as const
const BONES = [
  'hips',
  'torso',
  'head',
  ...LIMBS.flatMap((limb) => [`${limb}L`, `${limb}R`] as const),
] as const
export type Side = 'L' | 'R'

/** Weapons are larger than in the view of the player, to be recognized from afar. Gloves were modelled for it. */
const WEAPON_SCALE = 1.15
/** From the middle of the shoulders. */
export const WEAPON_PLACE = new THREE.Vector3(0.12, -0.17, -0.25)
/** From the grip and from the support of the weapon, before scaling. */
const WRISTS = { R: new THREE.Vector3(0.017, -0.08, 0.19), L: new THREE.Vector3(-0.052, -0.056, 0.118) }
const SHOULDER_HEIGHT = 1.425
/** Distance covered by a full cycle of both legs, meters: short steps at low speed. */
const CYCLE = { walk: 1.7, run: 3.6, runSpeed: 9 }
/** Share of the cycle a foot spends on the ground, then reach ahead and behind, and height of a step. */
const GROUND_SHARE = 0.36
const REACH = 0.4
const LIFT = 0.3
/** Left shoulder and left foot ahead. */
const TORSO_TURN = -0.5
/** Of the spring that absorbs a hit: the peak comes after a fifteenth of a second. */
const SPRING = 15
/** Radians. Beyond it hands no longer reach the weapon. */
const MAX_KNOCK = 0.38
const HIPS_TURN = -0.28

const UP = new THREE.Vector3(0, 1, 0)
const KNEE = new THREE.Vector3(0, 0, -1)
const ELBOW_AT_REST = new THREE.Vector3(0, 0, 1)
const ELBOWS = {
  L: new THREE.Vector3(-0.75, -1, 0.1).normalize(),
  R: new THREE.Vector3(0.6, -1, 0.5).normalize(),
}

export class OperatorPose {
  /** Holds the weapon. Turns up and down with the look. */
  readonly aim = new THREE.Group()
  readonly bones: Readonly<Record<(typeof BONES)[number], THREE.Object3D>>
  private phase = 0
  private stride = 0
  /** Leaning toward the right and ahead, radians. */
  private readonly lean = new THREE.Vector2()
  /** Knocked toward the right and ahead by a hit, radians. */
  private readonly knock = new THREE.Vector2()
  private readonly knockSpeed = new THREE.Vector2()
  private air = 0
  private dip = 0
  private fall = 0
  private time = 0

  constructor(root: THREE.Object3D) {
    const found = BONES.map((name) => {
      const bone = root.getObjectByName(name)
      if (!bone) throw new Error(`An operator has no ${name}.`)
      return [name, bone]
    })
    this.bones = Object.fromEntries(found) as typeof this.bones
  }

  hold(weapon: WeaponModel): void {
    weapon.group.scale.setScalar(WEAPON_SCALE)
    weapon.group.position.copy(WEAPON_PLACE)
    this.aim.add(weapon.group)
  }

  /** A hit that pushes toward the right and ahead. A length of 1 is as strong as it gets. */
  strike(right: number, ahead: number): void {
    // What one push at rest needs to reach the limit.
    const limit = MAX_KNOCK * SPRING * Math.E
    this.knockSpeed.x += right * limit
    this.knockSpeed.y += ahead * limit
    this.knockSpeed.clampLength(0, limit)
  }

  update(
    dt: number,
    { velocity, yaw, pitch, grounded }: Pose,
    { support }: WeaponModel,
    awake: boolean,
  ): void {
    const { hips, torso, head } = this.bones
    const ahead = -Math.sin(yaw) * velocity.x - Math.cos(yaw) * velocity.z
    const aside = Math.cos(yaw) * velocity.x - Math.sin(yaw) * velocity.z
    const speed = Math.hypot(ahead, aside)
    const ease = 1 - Math.exp(-12 * dt)
    this.time += dt
    this.stride += ((grounded ? Math.min(1, speed / 5) : 0) - this.stride) * ease
    this.air += ((grounded ? 0 : 1) - this.air) * ease
    this.lean.x += (THREE.MathUtils.clamp(aside / 60, -0.16, 0.16) - this.lean.x) * ease
    this.lean.y += (THREE.MathUtils.clamp(ahead / 45, -0.12, 0.3) - this.lean.y) * ease
    // Knees absorb the landing.
    if (grounded && this.fall < 0) this.dip = Math.min(0.2, -this.fall * 0.016)
    this.fall = grounded ? 0 : velocity.y
    this.dip *= Math.exp(-7 * dt)
    // Exact whatever the frame rate, unlike small steps.
    const { knock, knockSpeed } = this
    const fade = Math.exp(-SPRING * dt)
    momentum.copy(knockSpeed).addScaledVector(knock, SPRING)
    knock.addScaledVector(momentum, dt).multiplyScalar(fade)
    knock.clampLength(0, MAX_KNOCK)
    knockSpeed.addScaledVector(momentum, -SPRING * dt).multiplyScalar(fade)
    const run = Math.min(1, speed / CYCLE.runSpeed)
    this.phase += (speed * dt) / (CYCLE.walk + (CYCLE.run - CYCLE.walk) * run)
    this.phase %= 1

    const breath = Math.sin(this.time * 1.9) * (1 - this.stride)
    const bounce = Math.cos(this.phase * Math.PI * 4) * 0.028 * this.stride
    const low = 0.045 + this.stride * 0.05 + this.dip + (awake ? 0 : 0.1)
    hips.position.y = 0.95 - low + bounce + breath * 0.004 - knock.length() * 0.12
    hips.rotation.set(-this.lean.y * 0.35, HIPS_TURN * (1 - this.stride * 0.6), 0)
    const swing = Math.sin(this.phase * Math.PI * 2) * 0.09 * this.stride
    torso.rotation.set(
      -this.lean.y * 0.65 + pitch * 0.3 + (awake ? 0 : -0.45) - knock.y,
      TORSO_TURN - hips.rotation.y + swing,
      -this.lean.x - knock.x,
      'YXZ',
    )
    // The head looks where the player does, whatever the rest leans to.
    orientationOf(torso, chest)
    head.quaternion
      .copy(chest)
      .invert()
      .multiply(
        turned.setFromEuler(
          look.set(pitch * 0.85 - (awake ? 0 : 0.5) - knock.y * 0.6, 0, -this.lean.x * 0.4 - knock.x * 0.6),
        ),
      )

    const shoulders = hips.position.y - 0.95 + SHOULDER_HEIGHT
    this.aim.position.set(
      this.lean.x * 0.35 + knock.x * 0.3,
      shoulders + breath * 0.004,
      -Math.sin(this.lean.y) * 0.4 - knock.y * 0.3,
    )
    this.aim.rotation.x = awake ? pitch + knock.length() * 0.25 : -0.7
    this.leg('L', ahead, aside, speed)
    this.leg('R', ahead, aside, speed)
    this.arm('L', support)
    this.arm('R', ORIGIN)
  }

  private leg(side: Side, ahead: number, aside: number, speed: number): void {
    const {
      [`thigh${side}` as const]: thigh,
      [`shin${side}` as const]: shin,
      [`foot${side}` as const]: foot,
    } = this.bones
    const sign = side === 'L' ? -1 : 1
    const turn = (this.phase + (side === 'L' ? 0 : 0.5)) % 1
    // On the ground the foot goes back with it, then it comes ahead through the air.
    const isDown = turn < GROUND_SHARE
    const t = isDown ? turn / GROUND_SHARE : (turn - GROUND_SHARE) / (1 - GROUND_SHARE)
    const along = REACH * (isDown ? 1 - 2 * t : -Math.cos(t * Math.PI)) * this.stride
    const height = isDown ? 0 : Math.sin(Math.PI * t ** 0.75) * LIFT * this.stride
    const heel = isDown ? Math.max(0, t - 0.6) * 1.1 : Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.22)) * 0.95
    const way = speed > 0.3 ? 1 / speed : 0

    // Standing: feet apart, the left one ahead. In the air: a knee up, the other leg trailing.
    const still = 1 - this.stride
    const stance = still * (1 - this.air)
    target.set(
      sign * (0.128 + 0.05 * stance) + along * aside * way * 0.75,
      0.105 + height + this.air * (side === 'L' ? 0.36 : 0.2),
      sign * 0.13 * stance - along * ahead * way + this.air * (side === 'L' ? -0.2 : 0.3),
    )
    const toe = HIPS_TURN * still + sign * -0.16 * still
    knee.copy(KNEE).applyAxisAngle(UP, toe * 0.8 - sign * 0.12)
    bendLimb(thigh, shin, foot, target, knee, KNEE)
    turned.setFromEuler(
      look.set(
        -heel * this.stride * (ahead < -0.1 ? 0.4 : 1) - this.air * (side === 'L' ? 0.25 : 0.8),
        toe,
        0,
        'YXZ',
      ),
    )
    look.order = 'XYZ'
    orient(foot, turned)
  }

  private arm(side: Side, holds: THREE.Vector3): void {
    const {
      [`arm${side}` as const]: arm,
      [`forearm${side}` as const]: forearm,
      [`hand${side}` as const]: hand,
    } = this.bones
    this.aim.updateMatrix()
    target
      .copy(holds)
      .add(WRISTS[side])
      .multiplyScalar(WEAPON_SCALE)
      .add(WEAPON_PLACE)
      .applyMatrix4(this.aim.matrix)
    bendLimb(arm, forearm, hand, target, ELBOWS[side], ELBOW_AT_REST)
    orient(hand, this.aim.quaternion)
  }
}

/**
 * Turns two bones so that the third one reaches `goal`, with the joint between them toward `pole`. Everything is in the
 * space of the model. `restPole` is where this joint would go when the bones are not turned.
 */
export function bendLimb(
  upper: THREE.Object3D,
  lower: THREE.Object3D,
  end: THREE.Object3D,
  goal: THREE.Vector3,
  pole: THREE.Vector3,
  restPole: THREE.Vector3,
): void {
  const start = placeOf(upper, from)
  const [a, b] = [lower.position.length(), end.position.length()]
  direction.copy(goal).sub(start)
  // Never quite straight: the joint would jump from one side to the other.
  const distance = THREE.MathUtils.clamp(direction.length(), Math.abs(a - b) + 0.01, (a + b) * 0.998)
  direction.normalize()
  normal.crossVectors(direction, pole).normalize()
  bend.crossVectors(normal, direction)
  const forward = (a * a - b * b + distance * distance) / (2 * distance)
  const side = Math.sqrt(Math.max(0, a * a - forward * forward))
  joint.copy(direction).multiplyScalar(forward).addScaledVector(bend, side)
  direction.multiplyScalar(distance).sub(joint)

  orient(upper, turnBetween(lower.position, restPole, joint, normal))
  orient(lower, turnBetween(end.position, restPole, direction, normal))
}

/** Rotation from a bone at rest to the same bone along `along`, in the plane of `across`. */
function turnBetween(
  rest: THREE.Vector3,
  restPole: THREE.Vector3,
  along: THREE.Vector3,
  across: THREE.Vector3,
): THREE.Quaternion {
  y.copy(rest).normalize()
  x.crossVectors(y, restPole).normalize()
  atRest.setFromRotationMatrix(basis.makeBasis(x, y, z.crossVectors(x, y)))
  y.copy(along).normalize()
  x.copy(across)
  return turned.setFromRotationMatrix(basis.makeBasis(x, y, z.crossVectors(x, y))).multiply(atRest.invert())
}

/** Gives a bone its rotation in the space of the model. */
function orient(bone: THREE.Object3D, rotation: THREE.Quaternion): void {
  bone.quaternion.copy(orientationOf(bone.parent!, parentTurn).invert()).multiply(rotation)
}

const isBone = (node: THREE.Object3D | null): node is THREE.Bone => node instanceof THREE.Bone

function orientationOf(bone: THREE.Object3D, result: THREE.Quaternion): THREE.Quaternion {
  result.identity()
  for (let node: THREE.Object3D | null = bone; isBone(node); node = node.parent)
    result.premultiply(node.quaternion)
  return result
}

/** Place of a bone in the space of the model. */
export function placeOf(bone: THREE.Object3D, result: THREE.Vector3): THREE.Vector3 {
  result.copy(bone.position)
  for (let node = bone.parent; isBone(node); node = node.parent) {
    result.applyQuaternion(node.quaternion).add(node.position)
  }
  return result
}

// Reused at every frame.
const ORIGIN = new THREE.Vector3()
const momentum = new THREE.Vector2()
const look = new THREE.Euler()
const target = new THREE.Vector3()
const knee = new THREE.Vector3()
const from = new THREE.Vector3()
const direction = new THREE.Vector3()
const normal = new THREE.Vector3()
const bend = new THREE.Vector3()
const joint = new THREE.Vector3()
const x = new THREE.Vector3()
const y = new THREE.Vector3()
const z = new THREE.Vector3()
const basis = new THREE.Matrix4()
const chest = new THREE.Quaternion()
const turned = new THREE.Quaternion()
const atRest = new THREE.Quaternion()
const parentTurn = new THREE.Quaternion()
