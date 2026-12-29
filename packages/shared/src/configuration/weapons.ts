export const WEAPON_IDS = ['riveter', 'demolisher', 'lancer', 'breacher', 'arc9', 'foundry'] as const
/** Listed in slot order. */
export type WeaponId = (typeof WEAPON_IDS)[number]

export interface WeaponDefinition {
  name: string
  fire:
    | {
        mode: 'hitscan'
        range: number
        /** Pellets per shot, always in the same pattern. Damage and knockback are per pellet. */
        pellets?: { count: number; spreadDegrees: number }
      }
    /** Hits like a hitscan weapon, but is shown and heard as one continuous discharge. */
    | { mode: 'beam'; range: number }
    | {
        mode: 'projectile'
        /** m/s */
        speed: number
        splashRadius: number
        /** Share of the splash damage taken by the shooter. */
        selfDamage: number
      }
  /** Per shot, on a direct hit. */
  damage: number
  /** Seconds between two shots. */
  cooldown: number
  /** Speed given by a hit at full damage, m/s. */
  knockback: number
  /** Seconds before the weapon can fire after being selected. */
  switchSeconds: number
  /** `initial` comes with the weapon, `pickup` with an ammunition box or a duplicate weapon. */
  ammo: { initial: number; pickup: number; max: number }
}

export const WEAPONS: Readonly<Record<WeaponId, WeaponDefinition>> = {
  riveter: {
    name: 'RIVETER',
    fire: { mode: 'hitscan', range: 120 },
    damage: 7,
    cooldown: 1 / 12,
    knockback: 0.4,
    switchSeconds: 0.3,
    ammo: { initial: 100, pickup: 50, max: 200 },
  },
  demolisher: {
    name: 'DEMOLISHER',
    fire: { mode: 'projectile', speed: 25, splashRadius: 4.5, selfDamage: 0.35 },
    damage: 100,
    cooldown: 0.8,
    knockback: 13.5,
    switchSeconds: 0.4,
    ammo: { initial: 10, pickup: 5, max: 25 },
  },
  lancer: {
    name: 'LANCER',
    fire: { mode: 'hitscan', range: 120 },
    damage: 90,
    cooldown: 1.4,
    knockback: 6,
    switchSeconds: 0.4,
    ammo: { initial: 8, pickup: 4, max: 20 },
  },
  breacher: {
    name: 'BREACHER',
    fire: { mode: 'hitscan', range: 60, pellets: { count: 12, spreadDegrees: 4.5 } },
    damage: 8,
    cooldown: 1,
    knockback: 0.6,
    switchSeconds: 0.35,
    ammo: { initial: 10, pickup: 5, max: 25 },
  },
  arc9: {
    name: 'ARC-9',
    // 25 discharges of 5 damage: 125 damage per second.
    fire: { mode: 'beam', range: 18 },
    damage: 5,
    cooldown: 1 / 25,
    knockback: 0.35,
    switchSeconds: 0.35,
    ammo: { initial: 100, pickup: 50, max: 200 },
  },
  foundry: {
    name: 'FOUNDRY',
    fire: { mode: 'projectile', speed: 48, splashRadius: 1.5, selfDamage: 0.35 },
    damage: 18,
    cooldown: 1 / 10,
    knockback: 1.8,
    switchSeconds: 0.35,
    ammo: { initial: 50, pickup: 30, max: 150 },
  },
}
