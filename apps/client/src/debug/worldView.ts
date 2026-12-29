import {
  collisionFaces,
  degreesToRadians,
  type Level,
  type MapDefinition,
  type MovementConfig,
} from '@brutal-shift/shared'
import * as THREE from 'three'

export const WORLD_VIEWS = ['colliders', 'triggers', 'spawns'] as const
export type WorldViewId = (typeof WORLD_VIEWS)[number]

/** Wireframes of what the simulation sees, built the first time they are shown. */
export class WorldView {
  readonly group = new THREE.Group()
  private readonly views = new Map<WorldViewId, THREE.Object3D>()
  private readonly level: Level
  private readonly movement: MovementConfig

  constructor(level: Level, movement: MovementConfig) {
    this.level = level
    this.movement = movement
  }

  /** Returns true when the view is now visible. */
  toggle(id: WorldViewId): boolean {
    let view = this.views.get(id)
    if (view) {
      view.visible = !view.visible
      return view.visible
    }
    view = this.build(id)
    this.views.set(id, view)
    this.group.add(view)
    return true
  }

  private build(id: WorldViewId): THREE.Object3D {
    if (id === 'colliders') return this.colliders()
    return id === 'triggers' ? this.triggers(this.level.map) : this.spawns(this.level.map)
  }

  private colliders(): THREE.Object3D {
    const points = this.level.map.brushes
      .filter(({ decorative }) => !decorative)
      .flatMap((brush) => collisionFaces(brush))
      .flatMap(({ vertices }) => vertices.flatMap((a, i) => [a, vertices[(i + 1) % vertices.length]!]))
    const geometry = new THREE.BufferGeometry().setFromPoints(
      points.map(({ x, y, z }) => new THREE.Vector3(x, y, z)),
    )
    return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#5dff9b', fog: false }))
  }

  private triggers(map: MapDefinition): THREE.Object3D {
    const group = new THREE.Group()
    const box = ({ min, max }: { min: readonly number[]; max: readonly number[] }, color: string) => {
      const size = [0, 1, 2].map((i) => max[i]! - min[i]!) as [number, number, number]
      const wire = wireframe(new THREE.BoxGeometry(...size), color)
      wire.position.set(min[0]! + size[0] / 2, min[1]! + size[1] / 2, min[2]! + size[2] / 2)
      group.add(wire)
    }
    for (const volume of map.killVolumes) box(volume, '#ff3a24')
    for (const { trigger } of map.teleporters) box(trigger, '#8cbccb')
    for (const { position, radius, target } of map.jumpPads) {
      const pad = wireframe(new THREE.CylinderGeometry(radius, radius, 0.5, 16), '#ff6a16')
      pad.position.set(position[0], position[1] + 0.25, position[2])
      const landing = new THREE.AxesHelper(1)
      landing.position.set(...target)
      group.add(pad, landing)
    }
    return group
  }

  private spawns(map: MapDefinition): THREE.Object3D {
    const { height, radius } = this.movement
    const body = new THREE.CapsuleGeometry(radius, height - radius * 2, 3, 8).translate(0, height / 2, 0)
    const group = new THREE.Group()
    for (const { position, yaw } of map.spawns) {
      const spawn = wireframe(body, '#e7b52a')
      spawn.position.set(...position)
      const facing = degreesToRadians(yaw)
      spawn.add(
        new THREE.ArrowHelper(
          new THREE.Vector3(-Math.sin(facing), 0, -Math.cos(facing)),
          new THREE.Vector3(0, this.movement.eyeHeight, 0),
          1.4,
          '#e7b52a',
        ),
      )
      group.add(spawn)
    }
    return group
  }
}

const wireframe = (geometry: THREE.BufferGeometry, color: string): THREE.LineSegments =>
  new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color, fog: false }),
  )
