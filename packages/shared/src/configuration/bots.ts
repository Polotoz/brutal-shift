import type { WeaponId } from './weapons.ts'

export interface BotSkill {
  name: string
  /** Seconds between seeing someone and acting on it. */
  reaction: number
  /** Typical distance between the aim and the target, degrees. */
  aimError: number
  /** Fastest turn, degrees per second. */
  turnSpeed: number
  /** How quickly the aim follows: share of what remains covered every second. */
  tracking: number
  /** Aims where the target will be when a projectile arrives. */
  leads: boolean
  /** Goes to items just before they come back. */
  timesItems: boolean
  /** Strafe jumps on long straight ways. */
  strafeJumps: boolean
  /** Average seconds between two changes of side in a fight. */
  dodge: number
  /** Chance of jumping at each change of side. */
  jumpiness: number
}

export const BOT_SKILL_IDS = ['easy', 'normal', 'hard'] as const
export type BotSkillId = (typeof BOT_SKILL_IDS)[number]

export const BOT_SKILLS: Readonly<Record<BotSkillId, BotSkill>> = {
  easy: {
    name: 'EASY',
    reaction: 0.7,
    aimError: 7,
    turnSpeed: 200,
    tracking: 4,
    leads: false,
    timesItems: false,
    strafeJumps: false,
    dodge: 1.4,
    jumpiness: 0,
  },
  normal: {
    name: 'NORMAL',
    reaction: 0.4,
    aimError: 3.5,
    turnSpeed: 360,
    tracking: 7,
    leads: true,
    timesItems: false,
    strafeJumps: false,
    dodge: 0.8,
    jumpiness: 0.2,
  },
  hard: {
    name: 'HARD',
    reaction: 0.22,
    aimError: 1.6,
    turnSpeed: 600,
    tracking: 12,
    leads: true,
    timesItems: true,
    strafeJumps: true,
    dodge: 0.5,
    jumpiness: 0.35,
  },
}

/** Distances at which bots like each weapon, meters, and how much they like it there. */
export const BOT_WEAPONS: Readonly<Record<WeaponId, { range: readonly [number, number]; value: number }>> = {
  riveter: { range: [0, 40], value: 0.4 },
  demolisher: { range: [4.5, 22], value: 1 },
  lancer: { range: [12, 100], value: 0.95 },
  breacher: { range: [0, 9], value: 0.9 },
  arc9: { range: [0, 15], value: 0.95 },
  foundry: { range: [3, 25], value: 0.9 },
}

export const BOT_NAMES = [
  'ANVIL',
  'BOLT',
  'CINDER',
  'DROSS',
  'FLINT',
  'GIRDER',
  'INGOT',
  'MORTAR',
  'PISTON',
  'SLAG',
  'TORQUE',
  'WELDER',
] as const
