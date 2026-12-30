import { vec3 } from '@brutal-shift/shared'
import { PerspectiveCamera } from 'three'
import { describe, expect, it } from 'vitest'
import { PlayerCamera } from '../src/camera/playerCamera.ts'

/** Height of the eyes on each frame after a landing. */
function land(speed: number, frameRate: number): number[] {
  const player = new PlayerCamera()
  const camera = new PerspectiveCamera()
  player.land(speed)
  return Array.from({ length: frameRate }, () => {
    player.update(camera, vec3(), vec3(), true, 1.62, 0, 0, false, 1 / frameRate)
    return camera.position.y
  })
}

describe('the camera of the player', () => {
  it('goes down smoothly when landing, as much at any frame rate, and comes back', () => {
    for (const frameRate of [30, 60, 144]) {
      const heights = land(12, frameRate)
      expect(1.62 - Math.min(...heights)).toBeCloseTo(0.096, 2)
      expect(heights.at(-1)).toBeCloseTo(1.62, 3)
    }
    // Never at once: the first frame used to be the lowest.
    const [first] = land(12, 60)
    expect(1.62 - first!).toBeLessThan(0.075)
  })

  it('hardly moves for a small step', () => {
    expect(Math.min(...land(3, 60))).toBe(1.62)
  })
})
