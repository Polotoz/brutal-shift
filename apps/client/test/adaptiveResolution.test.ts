import { describe, expect, it } from 'vitest'
import { AdaptiveResolution } from '../src/rendering/adaptiveResolution.ts'

/**
 * Scale after `seconds` on a card that needs `full` ms for a whole picture, `fixed` of which whatever its size.
 * The computer misses one frame out of six above `limit` ms.
 */
function play(
  resolution: AdaptiveResolution,
  full: number,
  fixed: number,
  { seconds = 20, limit = Infinity } = {},
): number[] {
  const scales: number[] = []
  for (let i = 0; i < seconds * 20; i++) {
    const time = fixed + (full - fixed) * resolution.scale ** 2
    for (let frame = 0; frame < 3; frame++) resolution.follow(time > limit && (i + frame) % 6 === 0 ? 33 : 17)
    resolution.add(time)
    scales.push(resolution.scale)
  }
  return scales
}

describe('adaptive resolution', () => {
  it('leaves a fast card alone', () => {
    expect(new Set(play(new AdaptiveResolution(), 9, 4))).toEqual(new Set([1]))
  })

  it('lowers the resolution until 60 FPS, then stays there', () => {
    const scales = play(new AdaptiveResolution(), 19, 5)
    expect(scales.at(-1)).toBe(0.7)
    expect(new Set(scales.slice(-200)).size).toBe(1)
  })

  it('believes missed frames rather than the budget', () => {
    expect(play(new AdaptiveResolution(), 11.7, 4).at(-1)).toBe(1)
    const scales = play(new AdaptiveResolution(), 11.7, 4, { limit: 9.5 })
    expect(scales.at(-1)).toBe(0.9)
    expect(new Set(scales.slice(-200)).size).toBe(1)
  })

  it('keeps the picture sharp when the graphics card is not what is slow', () => {
    expect(play(new AdaptiveResolution(), 7, 4, { limit: 0 }).at(-1)).toBe(1)
    expect(play(new AdaptiveResolution(), 10.4, 4, { limit: 0 }).at(-1)).toBe(1)
  })

  it('never goes below the last step, and comes back when the scene is lighter', () => {
    const resolution = new AdaptiveResolution()
    expect(play(resolution, 60, 20).at(-1)).toBe(0.6)
    expect(play(resolution, 9, 4).at(-1)).toBe(1)
  })

  it('ignores a single slow frame', () => {
    const resolution = new AdaptiveResolution()
    for (let i = 0; i < 100; i++) resolution.add(i === 50 ? 80 : 8)
    expect(resolution.scale).toBe(1)
  })
})
