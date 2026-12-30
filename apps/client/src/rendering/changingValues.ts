import * as THREE from 'three'

/** One more than the frames that wait for the graphics card. */
const COPIES = 3

/**
 * Values sent to the graphics card on every frame. Direct3D makes it wait when they replace those the previous frame
 * still uses: 2.5 to 5 ms on integrated graphics, for a few particles. So every frame gets another copy.
 */
export class ChangingValues<T extends THREE.BufferAttribute = THREE.BufferAttribute> {
  /** To be read and written. */
  readonly values: T
  private readonly copies: T[]
  private turn = 0

  constructor(values: T) {
    this.values = values
    values.setUsage(THREE.DynamicDrawUsage)
    const copies = Array.from({ length: COPIES - 1 }, () => {
      const copy = values.clone() as T
      copy.array = values.array
      return copy
    })
    this.copies = [values, ...copies]
  }

  /** To be drawn from now on, in place of the previous one. */
  next(): T {
    this.turn = (this.turn + 1) % COPIES
    const copy = this.copies[this.turn]!
    copy.needsUpdate = true
    return copy
  }
}

export const changing = (count: number, itemSize: number): ChangingValues =>
  new ChangingValues(new THREE.BufferAttribute(new Float32Array(count * itemSize), itemSize))
