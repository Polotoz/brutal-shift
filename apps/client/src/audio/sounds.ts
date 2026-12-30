/*
 * Original sound effects, synthesized once at startup: no audio file is shipped. Continuous sounds
 * are in loops.ts.
 * Every recipe returns samples in -1..1; `t` is in seconds.
 */

type Recipe = { seconds: number; sample: (rate: number) => (t: number) => number }

export const TAU = Math.PI * 2
export const noise = () => Math.random() * 2 - 1
const decay = (t: number, seconds: number) => Math.exp((-t * 5) / seconds)
/** Phase in radians of a tone gliding exponentially from `from` to `to` Hz with time constant `glide`. */
const sweep = (t: number, from: number, to: number, glide: number) =>
  TAU * (to * t + (from - to) * glide * (1 - Math.exp(-t / glide)))
export const drive = (x: number) => Math.tanh(x)

/** One-pole low-pass filter whose cutoff may change on every sample. */
export function lowPass(rate: number): (input: number, cutoff: number) => number {
  let state = 0
  return (input, cutoff) => (state += (input - state) * (1 - Math.exp((-TAU * cutoff) / rate)))
}

/** Sum of inharmonic partials: struck metal. */
const metal = (t: number, base: number, seconds: number) =>
  [1, 2.76, 5.4, 8.93].reduce(
    (sum, ratio, i) => sum + Math.sin(TAU * base * ratio * t) * decay(t, seconds / (1 + i * 0.7)) * 0.5 ** i,
    0,
  )

const notes = (t: number, frequencies: readonly number[], spacing: number, length: number) =>
  frequencies.reduce((sum, frequency, i) => {
    const local = t - i * spacing
    if (local < 0) return sum
    const tone = Math.sin(TAU * frequency * local) + 0.35 * Math.sin(TAU * frequency * 2.01 * local)
    return sum + tone * decay(local, length) * Math.min(1, local * 400)
  }, 0)

const RECIPES = {
  // Compressed air and a steel hammer.
  riveter: {
    seconds: 0.16,
    sample: (rate) => {
      const air = lowPass(rate)
      return (t) =>
        drive(
          Math.sin(sweep(t, 420, 70, 0.012)) * decay(t, 0.09) * 1.3 +
            air(noise(), 5200) * decay(t, 0.06) * 1.1 +
            metal(t, 1150, 0.09) * 0.22,
        ) * 0.7
    },
  },
  demolisher: {
    seconds: 0.55,
    sample: (rate) => {
      const air = lowPass(rate)
      return (t) =>
        drive(
          Math.sin(sweep(t, 210, 42, 0.05)) * decay(t, 0.45) * 1.8 +
            air(noise(), 200 + 2600 * decay(t, 0.2)) * decay(t, 0.4) * 1.5 +
            metal(t, 310, 0.16) * 0.25,
        ) * 0.85
    },
  },
  lancer: {
    seconds: 1.1,
    sample: (rate) => {
      const air = lowPass(rate)
      return (t) =>
        drive(
          Math.sin(sweep(t, 2600, 90, 0.05) + Math.sin(TAU * 61 * t) * 1.6) * decay(t, 0.5) * 1.1 +
            noise() * decay(t, 0.035) +
            air(noise(), 900) * decay(t, 0.7) * 0.7 +
            Math.sin(sweep(t, 180, 48, 0.06)) * decay(t, 0.3) * 1.2,
        ) * 0.75
    },
  },
  // Four barrels at once: a hard crack, then the mechanism.
  breacher: {
    seconds: 0.7,
    sample: (rate) => {
      const blast = lowPass(rate)
      const tail = lowPass(rate)
      return (t) =>
        drive(
          Math.sin(sweep(t, 260, 46, 0.03)) * decay(t, 0.3) * 2 +
            blast(noise(), 700 + 7000 * decay(t, 0.09)) * decay(t, 0.22) * 2.6 +
            tail(noise(), 700) * decay(t, 0.6) * 1.2 +
            (t > 0.34 ? metal(t - 0.34, 520, 0.09) * 0.3 : 0) +
            (t > 0.46 ? metal(t - 0.46, 700, 0.1) * 0.3 : 0),
        ) * 0.9
    },
  },
  // Droplet of molten metal thrown by a piston.
  foundry: {
    seconds: 0.2,
    sample: (rate) => {
      const air = lowPass(rate)
      return (t) =>
        drive(
          Math.sin(sweep(t, 640, 120, 0.03)) * decay(t, 0.13) * 1.1 +
            Math.sin(sweep(t, 150, 60, 0.02)) * decay(t, 0.1) +
            air(noise(), 2600) * decay(t, 0.07) * 0.9,
        ) * 0.65
    },
  },
  splash: {
    seconds: 0.4,
    sample: (rate) => {
      const body = lowPass(rate)
      const slow = lowPass(rate)
      return (t) => {
        const raw = noise()
        // High-passed noise: metal sizzling on concrete.
        return drive(
          body(raw, 300 + 3000 * decay(t, 0.08)) * decay(t, 0.16) * 2.2 +
            (raw - slow(raw, 3500)) * decay(t, 0.38) * 0.35 +
            Math.sin(sweep(t, 190, 70, 0.03)) * decay(t, 0.12),
        )
      }
    },
  },
  arcStart: {
    seconds: 0.18,
    sample: () => (t) =>
      drive(noise() * decay(t, 0.05) * 1.4 + Math.sin(sweep(t, 90, 900, 0.03)) * decay(t, 0.15)) * 0.6,
  },
  // Somewhere else in the complex.
  clang: {
    seconds: 2.4,
    sample: (rate) => {
      const wall = lowPass(rate)
      return (t) =>
        wall(metal(t, 97, 2.2) * 0.8 + metal(t, 143, 1.6) * 0.5 + noise() * decay(t, 0.05), 1500) * 0.5
    },
  },
  groan: {
    seconds: 4,
    sample: (rate) => {
      const wall = lowPass(rate)
      return (t) =>
        wall(
          Math.sin(TAU * 58 * t + 5 * Math.sin(TAU * 0.4 * t) + 2 * Math.sin(TAU * 9.3 * t)) +
            0.5 * Math.sin(TAU * 131 * t + 9 * Math.sin(TAU * 0.27 * t)),
          420,
        ) *
        Math.sin((Math.PI * t) / 4) ** 2 *
        0.6
    },
  },
  explosion: {
    seconds: 1.5,
    sample: (rate) => {
      const body = lowPass(rate)
      const rubble = lowPass(rate)
      return (t) =>
        drive(
          Math.sin(sweep(t, 130, 28, 0.09)) * decay(t, 0.9) * 1.9 +
            body(noise(), 90 + 5200 * decay(t, 0.22)) * decay(t, 1.1) * 3 +
            rubble(noise() * (Math.random() < 0.02 ? 9 : 0), 1700) * decay(t, 1.4) * 1.4,
        ) * 0.95
    },
  },
  dry: { seconds: 0.07, sample: () => (t) => metal(t, 1700, 0.04) * 0.35 + noise() * decay(t, 0.01) * 0.3 },
  switch: {
    seconds: 0.2,
    sample: () => (t) =>
      (metal(t, 620, 0.07) + (t > 0.09 ? metal(t - 0.09, 940, 0.09) : 0)) * 0.32 +
      noise() * decay(t % 0.09, 0.015) * 0.15,
  },
  ricochet: {
    seconds: 0.14,
    sample: () => (t) => noise() * decay(t, 0.025) * 0.5 + metal(t, 1900, 0.1) * 0.16,
  },
  // Short and dry, so that it stays readable under automatic fire.
  hit: {
    seconds: 0.07,
    sample: () => (t) => Math.sin(TAU * 1480 * t) * decay(t, 0.055) * 0.7 + noise() * decay(t, 0.008) * 0.3,
  },
  destroyed: {
    seconds: 0.6,
    sample: () => (t) =>
      drive(metal(t, 340, 0.5) * 0.7 + metal(t, 497, 0.35) * 0.5 + noise() * decay(t, 0.12) * 0.8) * 0.7,
  },
  health: { seconds: 0.4, sample: () => (t) => notes(t, [392, 587], 0.07, 0.3) * 0.36 },
  armor: {
    seconds: 0.4,
    sample: () => (t) => metal(t, 520, 0.3) * 0.4 + notes(t, [294, 440], 0.06, 0.25) * 0.22,
  },
  ammo: {
    seconds: 0.22,
    sample: () => (t) => (metal(t, 880, 0.06) + (t > 0.07 ? metal(t - 0.07, 1180, 0.08) : 0)) * 0.36,
  },
  weapon: {
    seconds: 0.55,
    sample: () => (t) =>
      metal(t, 410, 0.12) * 0.45 +
      (t > 0.1 ? metal(t - 0.1, 640, 0.14) * 0.45 : 0) +
      notes(t, [196, 294, 392], 0.08, 0.35) * 0.2,
  },
  // A siren of the arena, going up for good news and down for the others.
  flagGood: { seconds: 0.9, sample: () => (t) => notes(t, [294, 392, 587], 0.12, 0.55) * 0.35 },
  flagBad: { seconds: 0.9, sample: () => (t) => notes(t, [330, 233, 165], 0.14, 0.55) * 0.4 },
  // The announcer has no voice: relays, a factory horn and struck pipes.
  tick: { seconds: 0.12, sample: () => (t) => metal(t, 760, 0.09) * 0.5 + noise() * decay(t, 0.006) * 0.2 },
  horn: {
    seconds: 1.1,
    sample: (rate) => {
      const body = lowPass(rate)
      return (t) => {
        const saw = (frequency: number) => ((t * frequency) % 1) * 2 - 1
        const level = Math.min(1, t * 30) * Math.min(1, (1.1 - t) * 4)
        return drive(body(saw(147) + saw(148.3) + saw(220.5), 1100) * 0.9) * level * 0.5
      }
    },
  },
  multiple: {
    seconds: 0.7,
    sample: () => (t) =>
      drive(metal(t, 330, 0.5) * 0.6 + (t > 0.09 ? metal(t - 0.09, 495, 0.55) * 0.7 : 0)) * 0.55,
  },
  victory: {
    seconds: 1.8,
    sample: () => (t) => notes(t, [220, 294, 330, 440, 587], 0.15, 1.1) * 0.3 + metal(t, 147, 1.2) * 0.2,
  },
  defeat: {
    seconds: 1.8,
    sample: () => (t) => notes(t, [330, 294, 220, 147], 0.22, 1.1) * 0.32 + metal(t, 98, 1.2) * 0.25,
  },
  returned: { seconds: 0.35, sample: () => (t) => Math.sin(sweep(t, 240, 660, 0.09)) * decay(t, 0.33) * 0.4 },
  hurt: {
    seconds: 0.26,
    sample: (rate) => {
      const body = lowPass(rate)
      return (t) =>
        drive(
          Math.sin(sweep(t, 230, 85, 0.05)) * decay(t, 0.2) * 1.3 + body(noise(), 900) * decay(t, 0.12) * 1.6,
        ) * 0.7
    },
  },
  death: {
    seconds: 0.9,
    sample: (rate) => {
      const body = lowPass(rate)
      return (t) =>
        drive(
          Math.sin(sweep(t, 190, 38, 0.2)) * decay(t, 0.8) * 1.5 + body(noise(), 500) * decay(t, 0.6) * 1.8,
        ) * 0.8
    },
  },
  jump: {
    seconds: 0.13,
    sample: (rate) => {
      const cloth = lowPass(rate)
      return (t) =>
        cloth(noise(), 700 + t * 6000) * decay(t, 0.1) * 0.9 +
        Math.sin(sweep(t, 120, 190, 0.05)) * decay(t, 0.09) * 0.3
    },
  },
  land: {
    seconds: 0.2,
    sample: (rate) => {
      const dust = lowPass(rate)
      return (t) =>
        Math.sin(sweep(t, 150, 52, 0.03)) * decay(t, 0.14) * 0.9 + dust(noise(), 1100) * decay(t, 0.1) * 0.9
    },
  },
  step: {
    seconds: 0.1,
    sample: (rate) => {
      const grit = lowPass(rate)
      return (t) =>
        Math.sin(sweep(t, 170, 80, 0.015)) * decay(t, 0.05) * 0.5 + grit(noise(), 1900) * decay(t, 0.05) * 0.7
    },
  },
  jumpPad: {
    seconds: 0.55,
    sample: (rate) => {
      const air = lowPass(rate)
      return (t) =>
        drive(
          Math.sin(sweep(t, 90, 430, 0.18)) * decay(t, 0.5) * 0.9 + air(noise(), 3000) * decay(t, 0.3) * 1.1,
        ) * 0.7
    },
  },
  teleport: {
    seconds: 0.8,
    sample: () => (t) =>
      Math.sin(sweep(t, 1700, 160, 0.16) + Math.sin(TAU * 23 * t) * 2.5) * decay(t, 0.75) * 0.5 +
      noise() * decay(t, 0.05) * 0.25,
  },
} as const satisfies Record<string, Recipe>

export type SoundId = keyof typeof RECIPES
export const SOUND_IDS = Object.keys(RECIPES) as SoundId[]

export function synthesize(id: SoundId, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, sample }: Recipe = RECIPES[id]
  const next = sample(rate)
  const data = new Float32Array(Math.ceil(seconds * rate))
  for (let i = 0; i < data.length; i++) {
    // The short fades at both ends prevent clicks.
    const fade = Math.min(1, i / 32, (data.length - i) / (rate * 0.01))
    data[i] = Math.max(-1, Math.min(1, next(i / rate))) * fade
  }
  return data
}

/** Impulse response of a large concrete hall. */
export function synthesizeHall(rate: number, seconds: number): Float32Array<ArrayBuffer> {
  const data = new Float32Array(Math.ceil(seconds * rate))
  const walls = lowPass(rate)
  for (let i = 0; i < data.length; i++) {
    const t = i / rate
    data[i] = walls(noise(), 400 + 4200 * Math.exp(-t * 5)) * Math.exp((-t * 6) / seconds)
  }
  return data
}
