import { fromTuple, vec3, type MapDefinition, type Vec3 } from '@brutal-shift/shared'
import type { AudioEngine, Voice } from './audioEngine.ts'

/** Seconds between two distant noises. */
const DISTANT_EVERY = [9, 24] as const
const DISTANT_METERS = 22

/** Background of the arena: a bed heard everywhere, its machines, and noises from further away. */
export class Ambience {
  private readonly audio: AudioEngine
  private machines: (Voice | null)[] = []
  private untilDistant: number = DISTANT_EVERY[0]

  constructor(audio: AudioEngine) {
    this.audio = audio
  }

  /** Call it once, when sound becomes available. The loops then follow the audio clock. */
  start(map: MapDefinition): void {
    this.audio.loop('complex', { volume: 0.55, bus: 'ambience' })
    this.follow(map)
  }

  /** Replaces the machines by those of another map. Does nothing before `start`. */
  follow({ ambience }: MapDefinition): void {
    for (const machine of this.machines) machine?.stop()
    this.machines = ambience.map(({ sound, position, volume }) =>
      this.audio.loop(sound, { volume, at: fromTuple(position), bus: 'ambience' }),
    )
  }

  update(dt: number, listener: Vec3): void {
    this.untilDistant -= dt
    if (this.untilDistant > 0) return
    const [least, most] = DISTANT_EVERY
    this.untilDistant = least + Math.random() * (most - least)
    const angle = Math.random() * Math.PI * 2
    this.audio.play(Math.random() < 0.6 ? 'clang' : 'groan', {
      at: vec3(
        listener.x + Math.cos(angle) * DISTANT_METERS,
        listener.y,
        listener.z + Math.sin(angle) * DISTANT_METERS,
      ),
      volume: 0.8 + Math.random() * 0.8,
      variation: 0.25,
      bus: 'ambience',
    })
  }
}
