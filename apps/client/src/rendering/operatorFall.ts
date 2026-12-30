import * as THREE from 'three'
import { bendLimb, placeOf, WEAPON_PLACE, type OperatorPose, type Side } from './operatorPose.ts'

/*
 * Someone who has just died: the knees give way, the body topples and lets go of the weapon. Like the pose, it is
 * computed from where the bones are, so that it starts from any movement and ends in any direction.
 */

const FALL_SECONDS = 0.55
const BOUNCE_SECONDS = 0.2
/** Of the hips above the floor: on the back there is the equipment. */
const LYING_HEIGHT = { back: 0.27, belly: 0.2 }
/** From the feet to where the hips end up. */
const HIPS_AWAY = 0.45
/** Where hands and feet end up from the hips, along the body. */
const SPREAD = {
  hand: { L: new THREE.Vector3(-0.52, 0.8, 0), R: new THREE.Vector3(0.62, 0.22, 0) },
  foot: { L: new THREE.Vector3(-0.17, -0.79, 0), R: new THREE.Vector3(0.24, -0.66, 0) },
}
const SIDES = ['L', 'R'] as const
const UP = new THREE.Vector3(0, 1, 0)
const KNEE = new THREE.Vector3(0, 0, -1)
const ELBOW = new THREE.Vector3(0, 0, 1)

interface Limb {
  bones: readonly [THREE.Object3D, THREE.Object3D, THREE.Object3D]
  from: THREE.Vector3
  /** From the hips, along the body. */
  to: THREE.Vector3
  pole: THREE.Vector3
  restPole: THREE.Vector3
}

interface Turn {
  node: THREE.Object3D
  from: THREE.Quaternion
  to: THREE.Quaternion
}

export class OperatorFall {
  private readonly hips: THREE.Object3D
  private readonly hipsFrom: THREE.Vector3
  private readonly hipsTo: THREE.Vector3
  private readonly facingFrom: THREE.Quaternion
  private readonly facingTo: THREE.Quaternion
  private readonly axis: THREE.Vector3
  private readonly limbs: Limb[]
  /** What only turns, from the parent. */
  private readonly turns: Turn[]
  private readonly aim: THREE.Object3D
  private readonly aimFrom: THREE.Vector3
  private readonly aimTo: THREE.Vector3
  private time = 0

  /** `toward` is where the head goes: horizontal, of length 1, in the space of the model. */
  constructor({ bones, aim }: OperatorPose, toward: THREE.Vector3) {
    // On the back or on the belly, whichever is closer.
    const isOnBack = toward.z >= 0
    const sign = isOnBack ? 1 : -1
    this.hips = bones.hips
    this.hipsFrom = bones.hips.position.clone()
    this.hipsTo = toward.clone().multiplyScalar(HIPS_AWAY)
    this.hipsTo.y = isOnBack ? LYING_HEIGHT.back : LYING_HEIGHT.belly
    this.facingFrom = bones.hips.quaternion.clone()
    this.facingTo = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(sign * toward.x, sign * toward.z))
    this.axis = new THREE.Vector3().crossVectors(UP, toward)

    const limb = (end: 'hand' | 'foot', side: Side): Limb => {
      const isLeg = end === 'foot'
      const [upper, lower] = isLeg ? (['thigh', 'shin'] as const) : (['arm', 'forearm'] as const)
      const chain = [bones[`${upper}${side}`], bones[`${lower}${side}`], bones[`${end}${side}`]] as const
      const out = side === 'L' ? -1 : 1
      return {
        bones: chain,
        from: placeOf(chain[2], new THREE.Vector3()),
        to: SPREAD[end][side],
        // Never toward the floor.
        pole: new THREE.Vector3(isLeg ? out : 0, isLeg ? 0 : -1, -0.6 * sign).normalize(),
        restPole: isLeg ? KNEE : ELBOW,
      }
    }
    this.limbs = SIDES.flatMap((side) => [limb('hand', side), limb('foot', side)])

    const turn = (node: THREE.Object3D, x: number, y: number, z: number): Turn => ({
      node,
      from: node.quaternion.clone(),
      to: new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)),
    })
    this.turns = [
      turn(bones.torso, 0, 0.12, 0.1),
      turn(bones.head, 0, 0.6, 0.15),
      ...SIDES.flatMap((side) => [
        turn(bones[`foot${side}`], isOnBack ? -0.6 : -1.3, side === 'L' ? 0.5 : -0.5, 0),
        turn(bones[`hand${side}`], 0, 0, 0),
      ]),
      // On its side.
      turn(aim, 0, 0.9, Math.PI / 2),
    ]
    this.aim = aim
    this.aimFrom = aim.position.clone()
    // Beside the body.
    this.aimTo = new THREE.Vector3(-toward.z, 0, toward.x).multiplyScalar(-0.75)
    this.aimTo.addScaledVector(toward, 0.35).sub(WEAPON_PLACE.clone().applyQuaternion(this.turns.at(-1)!.to))
    this.aimTo.y += 0.06
  }

  update(dt: number): void {
    this.time += dt
    const t = Math.min(1, this.time / FALL_SECONDS)
    const drop = t * t
    const loose = THREE.MathUtils.smoothstep(t, 0, 0.8)
    const { hips } = this
    hips.position.lerpVectors(this.hipsFrom, this.hipsTo, drop)
    const since = (this.time - FALL_SECONDS) / BOUNCE_SECONDS
    if (since > 0 && since < 1) hips.position.y += Math.sin(since * Math.PI) * 0.05
    hips.quaternion
      .setFromAxisAngle(this.axis, (drop * Math.PI) / 2)
      .multiply(facing.slerpQuaternions(this.facingFrom, this.facingTo, loose))
    for (const { node, from, to } of this.turns) node.quaternion.slerpQuaternions(from, to, loose)
    this.aim.position.lerpVectors(this.aimFrom, this.aimTo, drop)

    for (const { bones, from, to, pole, restPole } of this.limbs) {
      goal.copy(to).applyQuaternion(hips.quaternion).add(hips.position)
      goal.lerpVectors(from, goal, loose)
      goal.y = Math.max(0.08, goal.y)
      const [upper, lower, end] = bones
      bendLimb(upper, lower, end, goal, bend.copy(pole).applyQuaternion(hips.quaternion), restPole)
    }
  }
}

// Reused at every frame.
const facing = new THREE.Quaternion()
const goal = new THREE.Vector3()
const bend = new THREE.Vector3()
