import type { Vec3 } from '@brutal-shift/shared'
import { LOOP_IDS, synthesizeLoop, type LoopId } from './loops.ts'
import { SOUND_IDS, synthesize, synthesizeHall, type SoundId } from './sounds.ts'

export interface AudioOptions {
  masterVolume: number
  effectsVolume: number
  ambienceVolume: number
  announcerVolume: number
}

type Bus = 'effects' | 'ambience' | 'announcer'

export interface PlayOptions {
  volume?: number
  /** World position. Without it, the sound comes from the player. */
  at?: Vec3
  /** Random change of pitch, 0.05 means ±5%. */
  variation?: number
  bus?: Bus
}

/** A continuous sound being played. */
export interface Voice {
  move(at: Vec3): void
  stop(): void
}

/** Of the synthesized samples. The browser converts them to the rate of the sound card. */
const SAMPLE_RATE = 48_000
/** Continuous sounds are dull enough for half of it, in half the time. */
const LOOP_RATE = 24_000
const HALL_SECONDS = 1.3
const HALL_LEVEL = 0.16
const VOICE_FADE_SECONDS = 0.05

type Samples = Float32Array<ArrayBuffer>

interface Graph {
  context: AudioContext
  master: GainNode
  buses: Record<Bus, GainNode>
  sounds: Record<SoundId, AudioBuffer>
  loops: Record<LoopId, AudioBuffer>
}

/** Plays the synthesized sounds. Silent until `start` is called from a user gesture. */
export class AudioEngine {
  private graph: Graph | undefined
  private samples: { sounds: Record<SoundId, Samples>; loops: Record<LoopId, Samples[]> } | undefined
  private options: AudioOptions = {
    masterVolume: 0,
    effectsVolume: 0,
    ambienceVolume: 0,
    announcerVolume: 0,
  }

  /** Computes every sound. Takes a few tenths of a second: call it while loading. */
  prepare(): void {
    this.samples ??= {
      sounds: mapIds(SOUND_IDS, (id) => synthesize(id, SAMPLE_RATE)),
      // Two different channels make the background surround the player.
      loops: mapIds(LOOP_IDS, (id) =>
        Array.from({ length: id === 'complex' ? 2 : 1 }, () => synthesizeLoop(id, LOOP_RATE)),
      ),
    }
  }

  /** Browsers only allow sound after a click or a key press. Returns true the first time it works. */
  start(): boolean {
    const isFirst = !this.graph
    try {
      this.graph ??= this.createGraph()
    } catch (error) {
      // The game stays playable without any audio device.
      console.warn('Sound is unavailable.', error)
      return false
    }
    this.configure(this.options)
    this.resume()
    return isFirst
  }

  suspend(): void {
    this.graph?.context.suspend().catch((error: unknown) => console.warn('Could not pause sound.', error))
  }

  resume(): void {
    this.graph?.context.resume().catch((error: unknown) => console.warn('Could not resume sound.', error))
  }

  configure({ masterVolume, effectsVolume, ambienceVolume, announcerVolume }: AudioOptions): void {
    this.options = { masterVolume, effectsVolume, ambienceVolume, announcerVolume }
    if (!this.graph) return
    // Squared: equal slider moves sound like equal volume changes.
    this.graph.master.gain.value = masterVolume ** 2
    this.graph.buses.effects.gain.value = effectsVolume ** 2
    this.graph.buses.ambience.gain.value = ambienceVolume ** 2
    this.graph.buses.announcer.gain.value = announcerVolume ** 2
  }

  play(id: SoundId, { volume = 1, at, variation = 0, bus = 'effects' }: PlayOptions = {}): void {
    if (this.graph?.context.state !== 'running') return
    const { context, buses, sounds } = this.graph
    const source = new AudioBufferSourceNode(context, {
      buffer: sounds[id],
      playbackRate: 1 + (Math.random() * 2 - 1) * variation,
    })
    const gain = new GainNode(context, { gain: volume })
    source.connect(gain)
    if (at) gain.connect(createPanner(context, at)).connect(buses[bus])
    else gain.connect(buses[bus])
    source.start()
  }

  /** Starts a continuous sound, or returns null when sound is off. */
  loop(id: LoopId, { volume = 1, at, bus = 'effects' }: Omit<PlayOptions, 'variation'> = {}): Voice | null {
    if (!this.graph) return null
    const { context, buses, loops } = this.graph
    const buffer = loops[id]
    const source = new AudioBufferSourceNode(context, { buffer, loop: true })
    const gain = new GainNode(context, { gain: 0 })
    gain.gain.linearRampToValueAtTime(volume, context.currentTime + VOICE_FADE_SECONDS)
    const panner = at && createPanner(context, at)
    if (panner) source.connect(gain).connect(panner).connect(buses[bus])
    else source.connect(gain).connect(buses[bus])
    // A random start keeps two identical machines from sounding like one.
    source.start(0, Math.random() * buffer.duration)
    return {
      move: ({ x, y, z }) => {
        if (!panner) return
        panner.positionX.value = x
        panner.positionY.value = y
        panner.positionZ.value = z
      },
      stop: () => {
        const end = context.currentTime + VOICE_FADE_SECONDS
        gain.gain.cancelScheduledValues(context.currentTime)
        gain.gain.setValueAtTime(gain.gain.value, context.currentTime)
        gain.gain.linearRampToValueAtTime(0, end)
        source.stop(end)
      },
    }
  }

  /** `forward` must be a unit vector. */
  listen(position: Vec3, forward: Vec3): void {
    if (!this.graph) return
    const { listener } = this.graph.context
    // Firefox only knows the older methods.
    if (!('positionX' in listener)) {
      const legacy = listener as AudioListener
      legacy.setPosition(position.x, position.y, position.z)
      legacy.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0)
      return
    }
    listener.positionX.value = position.x
    listener.positionY.value = position.y
    listener.positionZ.value = position.z
    listener.forwardX.value = forward.x
    listener.forwardY.value = forward.y
    listener.forwardZ.value = forward.z
  }

  private createGraph(): Graph {
    this.prepare()
    const { sounds, loops } = this.samples!
    const context = new AudioContext({ latencyHint: 'interactive' })
    const toBuffer = (channels: Samples[], rate: number) => {
      const buffer = context.createBuffer(channels.length, channels[0]!.length, rate)
      channels.forEach((data, i) => buffer.copyToChannel(data, i))
      return buffer
    }

    const master = new GainNode(context)
    // Explosions on top of automatic fire must not clip.
    const limiter = new DynamicsCompressorNode(context, {
      threshold: -10,
      ratio: 12,
      attack: 0.002,
      release: 0.12,
    })
    master.connect(limiter).connect(context.destination)
    const rate = context.sampleRate
    const hall = new ConvolverNode(context, {
      buffer: toBuffer([synthesizeHall(rate, HALL_SECONDS), synthesizeHall(rate, HALL_SECONDS)], rate),
    })
    hall.connect(new GainNode(context, { gain: HALL_LEVEL })).connect(master)
    const createBus = () => {
      const bus = new GainNode(context)
      bus.connect(master)
      bus.connect(hall)
      return bus
    }
    return {
      context,
      master,
      buses: { effects: createBus(), ambience: createBus(), announcer: createBus() },
      sounds: mapIds(SOUND_IDS, (id) => toBuffer([sounds[id]], SAMPLE_RATE)),
      loops: mapIds(LOOP_IDS, (id) => toBuffer(loops[id], LOOP_RATE)),
    }
  }
}

const mapIds = <K extends string, T>(ids: readonly K[], value: (id: K) => T): Record<K, T> =>
  Object.fromEntries(ids.map((id) => [id, value(id)])) as Record<K, T>

const createPanner = (context: AudioContext, { x, y, z }: Vec3): PannerNode =>
  new PannerNode(context, {
    panningModel: 'equalpower',
    distanceModel: 'inverse',
    refDistance: 5,
    rolloffFactor: 1.1,
    positionX: x,
    positionY: y,
    positionZ: z,
  })
