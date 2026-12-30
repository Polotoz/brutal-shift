import { vec3 } from '@brutal-shift/shared'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { OperatorFall } from '../src/rendering/operatorFall.ts'
import { bendLimb, OperatorPose } from '../src/rendering/operatorPose.ts'

const FORWARD = new THREE.Vector3(0, 0, -1)

function bone(name: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone {
  const made = new THREE.Bone()
  made.name = name
  made.position.set(x, y, z)
  parent.add(made)
  return made
}

/** Same places as in art/blender/operators.py. */
function createSkeleton(): THREE.Group {
  const root = new THREE.Group()
  const hips = bone('hips', root, 0, 0.95, 0)
  const torso = bone('torso', hips, 0, 0.09, 0)
  bone('head', torso, 0, 0.46, 0)
  for (const [side, s] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    const shin = bone(`shin${side}`, bone(`thigh${side}`, hips, s * 0.108, -0.03, 0), s * 0.014, -0.41, 0)
    bone(`foot${side}`, shin, s * 0.006, -0.405, 0.016)
    const arm = bone(`arm${side}`, torso, s * 0.232, 0.385, 0.005)
    const forearm = bone(`forearm${side}`, arm, s * 0.202, -0.202, 0)
    bone(`hand${side}`, forearm, s * 0.187, -0.187, 0)
  }
  return root
}

const placeOf = (root: THREE.Object3D, name: string) => {
  root.updateMatrixWorld(true)
  return root.getObjectByName(name)!.getWorldPosition(new THREE.Vector3())
}

describe('bending a limb', () => {
  const limb = () => {
    const root = createSkeleton()
    const [thigh, shin, foot] = ['thighL', 'shinL', 'footL'].map((name) => root.getObjectByName(name)!)
    root.getObjectByName('hips')!.rotation.set(0.2, -0.4, 0.1)
    return { root, reach: (goal: THREE.Vector3) => bendLimb(thigh!, shin!, foot!, goal, FORWARD, FORWARD) }
  }

  it('puts the end on its goal, with the joint ahead', () => {
    const { root, reach } = limb()
    const goal = new THREE.Vector3(-0.2, 0.3, 0.1)
    reach(goal)
    expect(placeOf(root, 'footL').distanceTo(goal)).toBeLessThan(1e-4)
    const middle = placeOf(root, 'thighL').add(goal).multiplyScalar(0.5)
    expect(placeOf(root, 'shinL').z).toBeLessThan(middle.z)
  })

  it('stretches toward a goal out of reach', () => {
    const { root, reach } = limb()
    reach(new THREE.Vector3(0, -3, 0))
    const length = placeOf(root, 'thighL').distanceTo(placeOf(root, 'footL'))
    expect(length).toBeGreaterThan(0.8)
    expect(length).toBeLessThan(0.82)
  })
})

describe('an operator', () => {
  const weapon = {
    group: new THREE.Group(),
    slide: new THREE.Group(),
    muzzle: new THREE.Vector3(0, 0, -0.5),
    support: new THREE.Vector3(0, -0.084, -0.222),
  }
  const pose = { position: vec3(), velocity: vec3(), yaw: 0, pitch: 0, grounded: true }

  it('stands with both feet on the floor and both hands on the weapon', () => {
    const root = createSkeleton()
    const operator = new OperatorPose(root)
    operator.hold(weapon)
    root.add(operator.aim)
    for (const pitch of [-1.2, 0, 1.2]) {
      operator.update(0.016, { ...pose, pitch }, weapon, true)
      for (const side of ['L', 'R']) expect(placeOf(root, `foot${side}`).y).toBeCloseTo(0.105, 2)
      expect(
        placeOf(root, 'handR').distanceTo(weapon.group.getWorldPosition(new THREE.Vector3())),
      ).toBeLessThan(0.26)
      const support = weapon.group.localToWorld(weapon.support.clone())
      expect(placeOf(root, 'handL').distanceTo(support)).toBeLessThan(0.26)
    }
  })

  it('never goes through the floor while running', () => {
    const root = createSkeleton()
    const operator = new OperatorPose(root)
    for (let i = 0; i < 120; i++) {
      operator.update(1 / 60, { ...pose, velocity: vec3(4, 0, -9) }, weapon, true)
      for (const side of ['L', 'R']) expect(placeOf(root, `foot${side}`).y).toBeGreaterThan(0.1)
    }
  })

  it('is shaken by hits without letting go of the weapon, then stands still again', () => {
    const root = createSkeleton()
    const operator = new OperatorPose(root)
    operator.hold(weapon)
    root.add(operator.aim)
    operator.update(1, pose, weapon, true)
    const rest = placeOf(root, 'head')
    let furthest = 0
    for (let i = 0; i < 180; i++) {
      // A burst from the front, that pushes backward.
      if (i < 60 && i % 5 === 0) operator.strike(0, -1)
      operator.update(1 / 60, pose, weapon, true)
      const head = placeOf(root, 'head')
      if (head.distanceTo(rest) > furthest) expect(head.z).toBeGreaterThan(rest.z)
      furthest = Math.max(furthest, head.distanceTo(rest))
      const support = weapon.group.localToWorld(weapon.support.clone())
      expect(placeOf(root, 'handL').distanceTo(support)).toBeLessThan(0.3)
    }
    expect(furthest).toBeGreaterThan(0.1)
    expect(furthest).toBeLessThan(0.35)
    expect(placeOf(root, 'head').distanceTo(rest)).toBeLessThan(0.02)
  })

  it('falls whichever way it is pushed, and ends on the floor', () => {
    for (let turn = 0; turn < 8; turn++) {
      const root = createSkeleton()
      const operator = new OperatorPose(root)
      operator.hold(weapon)
      root.add(operator.aim)
      for (let i = 0; i < 20; i++)
        operator.update(1 / 60, { ...pose, velocity: vec3(0, 0, -9) }, weapon, true)
      const toward = new THREE.Vector3(0, 0, 1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn * 0.785)
      const fall = new OperatorFall(operator, toward)
      const before = placeOf(root, 'head')
      fall.update(1e-6)
      expect(placeOf(root, 'head').distanceTo(before)).toBeLessThan(0.01)
      for (let i = 0; i < 60; i++) {
        fall.update(1 / 60)
        for (const name of [
          'head',
          'handL',
          'handR',
          'footL',
          'footR',
          'shinL',
          'shinR',
          'forearmL',
          'forearmR',
        ])
          expect(placeOf(root, name).y).toBeGreaterThan(0.03)
      }
      const head = placeOf(root, 'head')
      expect(head.y).toBeLessThan(0.5)
      expect(head.dot(toward)).toBeGreaterThan(0.8)
      expect(weapon.group.getWorldPosition(new THREE.Vector3()).y).toBeLessThan(0.15)
    }
  })
})
