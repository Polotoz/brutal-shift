import { drive, lowPass, noise, TAU } from './sounds.ts'

/*
 * Continuous sounds, synthesized once at startup. Each recipe may be any endless signal: the end is
 * cross-faded into the beginning, so that the loop has no seam.
 */

type Recipe = { seconds: number; sample: (rate: number) => (t: number) => number }

const FADE_SECONDS = 0.4

/** Slow random wandering between 0 and 1. */
function wander(rate: number, frequency: number): () => number {
  let from = Math.random()
  let to = Math.random()
  let position = 0
  return () => {
    position += frequency / rate
    if (position >= 1) {
      position -= 1
      from = to
      to = Math.random()
    }
    const smooth = position * position * (3 - 2 * position)
    return from + (to - from) * smooth
  }
}

/** Rare clicks, `density` per second. */
const crackle = (rate: number, density: number) => () => (Math.random() < density / rate ? noise() * 6 : 0)

const RECIPES = {
  // Heard everywhere: ventilation, and machines too far away to be located.
  complex: {
    seconds: 9,
    sample: (rate) => {
      const rumble = lowPass(rate)
      const air = lowPass(rate)
      const swell = wander(rate, 0.5)
      return (t) => {
        const level = 0.6 + 0.4 * swell()
        return (
          rumble(noise(), 70) * 3.2 * level +
          air(noise(), 420) * 0.32 * (1.4 - level) +
          Math.sin(TAU * 41 * t) * 0.07 +
          Math.sin(TAU * 61.5 * t) * 0.04 * level
        )
      }
    },
  },
  core: {
    seconds: 5,
    sample: (rate) => {
      const plasma = lowPass(rate)
      const surge = wander(rate, 1.4)
      return (t) =>
        drive(
          Math.sin(TAU * 48 * t) * 0.6 +
            Math.sin(TAU * 96.4 * t) * 0.35 +
            Math.sin(TAU * 144.8 * t + Math.sin(TAU * 0.6 * t)) * 0.2 +
            plasma(noise(), 260) * (0.7 + surge() * 1.6),
        ) * 0.6
    },
  },
  fan: {
    seconds: 4,
    sample: (rate) => {
      const air = lowPass(rate)
      return (t) => {
        const blade = 0.5 + 0.5 * Math.sin(TAU * 5 * t)
        return air(noise(), 350 + 500 * blade) * (0.5 + blade ** 2) * 1.1 + Math.sin(TAU * 87 * t) * 0.05
      }
    },
  },
  furnace: {
    seconds: 5,
    sample: (rate) => {
      const roar = lowPass(rate)
      const sparks = lowPass(rate)
      const breath = wander(rate, 4)
      const pops = crackle(rate, 9)
      return () => roar(noise(), 170 + 240 * breath()) * 1.9 + sparks(pops(), 2600)
    },
  },
  steam: {
    seconds: 4,
    sample: (rate) => {
      const low = lowPass(rate)
      const pressure = wander(rate, 1.2)
      return () => {
        const raw = noise()
        return (raw - low(raw, 2400)) * (0.1 + 0.22 * pressure() ** 2)
      }
    },
  },
  buzz: {
    seconds: 3,
    sample: (rate) => {
      const shell = lowPass(rate)
      const fault = wander(rate, 11)
      return (t) => {
        const wave = ((t * 100) % 1) * 2 - 1
        return shell(wave * (fault() > 0.72 ? 0.15 : 1), 1900) * 0.28
      }
    },
  },
  portal: {
    seconds: 5,
    sample: (rate) => {
      const veil = lowPass(rate)
      return (t) =>
        Math.sin(TAU * 110 * t + 3 * Math.sin(TAU * 0.8 * t)) * 0.22 +
        Math.sin(TAU * 331 * t + 4 * Math.sin(TAU * 1.4 * t)) * 0.1 * (1 + Math.sin(TAU * 0.6 * t)) +
        veil(noise(), 900) * 0.22
    },
  },
  pump: {
    seconds: 4,
    sample: (rate) => {
      const valve = lowPass(rate)
      return (t) => {
        const stroke = (t * 1.25) % 1
        return (
          Math.sin(TAU * 52 * t) * Math.exp(-stroke * 9) * 0.9 +
          valve(noise(), 1500) * Math.exp(-(((stroke - 0.5) * 7) ** 2)) * 0.35 +
          Math.sin(TAU * 74 * t) * 0.07
        )
      }
    },
  },
  arc: {
    seconds: 1.5,
    sample: (rate) => {
      const skin = lowPass(rate)
      const strength = wander(rate, 34)
      const snaps = crackle(rate, 160)
      return (t) =>
        drive(
          (((t * 118) % 1) * 2 - 1) * 0.55 * (0.4 + strength()) +
            Math.sin(TAU * 236 * t + 4 * strength()) * 0.3 +
            skin(noise() * strength() * 1.3 + snaps(), 6500) * 0.8,
        ) * 0.6
    },
  },
  chargeFlight: {
    seconds: 1.5,
    sample: (rate) => {
      const jet = lowPass(rate)
      const wobble = wander(rate, 22)
      return (t) => drive(jet(noise(), 700 + 900 * wobble()) * 2 + Math.sin(TAU * 92 * t) * 0.3) * 0.7
    },
  },
  moltenFlight: {
    seconds: 1.5,
    sample: (rate) => {
      const hiss = lowPass(rate)
      return (t) => hiss(noise(), 1700) * 0.6 + Math.sin(TAU * 310 * t + 3 * Math.sin(TAU * 27 * t)) * 0.16
    },
  },
} as const satisfies Record<string, Recipe>

export type LoopId = keyof typeof RECIPES
export const LOOP_IDS = Object.keys(RECIPES) as LoopId[]

export function synthesizeLoop(id: LoopId, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, sample }: Recipe = RECIPES[id]
  const next = sample(rate)
  const length = Math.ceil(seconds * rate)
  const fade = Math.ceil(FADE_SECONDS * rate)
  const raw = Float32Array.from({ length: length + fade }, (_, i) => next(i / rate))
  const data = raw.slice(0, length)
  for (let i = 0; i < fade; i++) {
    // Equal power: both ends are unrelated noises.
    const t = ((i / fade) * Math.PI) / 2
    data[i] = raw[i]! * Math.sin(t) + raw[length + i]! * Math.cos(t)
  }
  return data.map((x) => Math.max(-1, Math.min(1, x)))
}
