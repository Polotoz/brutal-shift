import { describe, expect, it } from 'vitest'
import { collisionFaces } from '../src/maps/geometry.ts'
import type { Brush } from '../src/maps/types.ts'
import { SweptHull } from '../src/physics/sweptHull.ts'
import { addScaled, dot, length, normalize, vec3 } from '../src/types/vec3.ts'

const material = 'concrete'
const brushes: Brush[] = [
  { type: 'box', min: [-3, -1, -2], max: [3, 1, 2], material },
  { type: 'ramp', min: [-3, -1, -2], max: [3, 2, 2], up: '+x', material },
  { type: 'ramp', min: [-3, -1, -2], max: [3, 2, 2], up: '-z', material },
  { type: 'cylinder', from: [0, -2, 0], to: [0, 2, 0], radius: 2, segments: 12, material },
  { type: 'cylinder', from: [-2, 0, 0], to: [2, 1, 1], radius: 1, segments: 8, material },
  {
    type: 'prism',
    points: [
      [-2, -2],
      [2, -2],
      [0, 3],
    ],
    y0: -1,
    y1: 1,
    material,
  },
]

/** Deterministic pseudo-random numbers in [-1, 1]. */
function* noise(seed = 1): Generator<number, never> {
  for (;;) {
    seed = (seed * 16807) % 2147483647
    yield (seed / 2147483647) * 2 - 1
  }
}

describe('SweptHull', () => {
  it.each(brushes)('sweeps agree with the distance field ($type, $up)', (brush) => {
    const hull = new SweptHull(collisionFaces(brush), 1.16)
    const random = noise()
    const next = () => random.next().value
    let hits = 0
    for (let i = 0; i < 1500; i++) {
      const origin = vec3(next() * 6, next() * 6, next() * 6)
      const direction = normalize(vec3(next(), next(), next()))
      const start = hull.closest(origin)
      expect(length(start.normal)).toBeCloseTo(1, 6)
      if (start.distance <= 0.33) continue
      const hit = hull.sweep(origin, direction, 20, 0.33)
      const travel = hit ? hit.distance : 20
      // No earlier contact along the way, and exact contact at the reported distance.
      for (let k = 0; k < 20; k++) {
        const p = addScaled({ ...origin }, direction, (travel * k) / 20)
        expect(hull.closest(p).distance).toBeGreaterThan(0.33 - 1e-6)
      }
      if (!hit) continue
      hits++
      const contact = hull.closest(addScaled({ ...origin }, direction, hit.distance))
      expect(contact.distance).toBeCloseTo(0.33, 5)
      expect(dot(contact.normal, hit.normal)).toBeGreaterThan(0.9999)
    }
    expect(hits).toBeGreaterThan(50)
  })
})
