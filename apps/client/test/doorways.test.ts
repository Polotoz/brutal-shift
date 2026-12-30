import { CollisionWorld, initPhysics, MAPS, vec3 } from '@brutal-shift/shared'
import * as THREE from 'three'
import { beforeAll, expect, test } from 'vitest'
import { Doorways } from '../src/rendering/doorways.ts'

const EYE = 1.6
beforeAll(initPhysics)

const NAVIGATION = import.meta.glob<{ nodes: number[] }>('../../server/navigation/*.json', { eager: true })
const several = Object.values(MAPS).filter(({ rooms = [] }) => rooms.length > 1)

/** Whatever a ray of light reaches from where someone can stand must be in a room that is drawn. */
test.each(several.map((map) => [map.name, map] as const))('%s never hides a room in sight', (_, map) => {
  const doorways = new Doorways(map)
  const world = new CollisionWorld(
    map.brushes.filter((brush) => !brush.decorative),
    1.8,
    0.4,
  )
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 200)
  const { nodes } = NAVIGATION[`../../server/navigation/${map.id}.json`]!
  const volumes = map.rooms!.map((room) =>
    room.volumes.map(({ min, max }) => new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max))),
  )
  const wrong: unknown[] = []
  let hidden = 0
  let looks = 0
  const count = nodes.length / 3
  for (let n = 0; n < count; n += Math.ceil(count / 90)) {
    // Stored in centimeters.
    const [x, y, z] = nodes.slice(n * 3, n * 3 + 3).map((value) => value / 100) as [number, number, number]
    camera.position.set(x, y + EYE, z)
    for (let turn = 0; turn < 8; turn++) {
      camera.rotation.set(((n % 5) - 2) * 0.35, (turn * Math.PI) / 4 + n, 0, 'YXZ')
      const visible = doorways.visibleFrom(camera)
      hidden += volumes.length - visible.size
      looks++
      for (let ray = 0; ray < 60; ray++) {
        const point = new THREE.Vector3(
          ((ray % 10) / 4.5 - 1) * 0.98,
          (Math.floor(ray / 10) / 2.5 - 1) * 0.98,
          0.5,
        )
        const direction = point.unproject(camera).sub(camera.position).normalize()
        const hit = world.castRay(vec3(x, y + EYE, z), direction, 200)
        if (!hit) continue
        const end = camera.position.clone().addScaledVector(direction, hit.distance - 0.05)
        const room = volumes.findIndex((boxes) => boxes.some((box) => box.containsPoint(end)))
        if (room >= 0 && !visible.has(room)) wrong.push([camera.position.toArray(), end.toArray(), room])
      }
    }
  }
  world.dispose()
  expect(wrong).toEqual([])
  // It must also be of some use.
  expect(hidden / looks).toBeGreaterThan(0.5)
})
