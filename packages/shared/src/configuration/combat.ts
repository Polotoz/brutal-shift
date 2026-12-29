import type { WeaponId } from './weapons.ts'

export const COMBAT = {
  startingHealth: 100,
  startingArmor: 0,
  maxArmor: 200,
  /** Share of incoming damage taken by armor while there is some left. */
  armorAbsorption: 0.66,
  startingWeapon: 'riveter' as WeaponId,
  /** Seconds before a destroyed training target comes back. */
  targetRespawnSeconds: 2.5,
} as const

/** What the players of a mode fight with. */
export interface Arsenal {
  /** In hand on arrival. */
  weapon: WeaponId
  armor: number
  unlimitedAmmo: boolean
  /** Any hit kills. */
  oneHit: boolean
  /** Whether explosions hurt whoever caused them. They always push. */
  selfDamage: boolean
  /** Which items of the map exist. `vitals` are health and armor. */
  items: 'all' | 'vitals' | 'none'
}

export const NORMAL_ARSENAL: Readonly<Arsenal> = {
  weapon: COMBAT.startingWeapon,
  armor: COMBAT.startingArmor,
  unlimitedAmmo: false,
  oneHit: false,
  selfDamage: true,
  items: 'all',
}

export type ItemDefinition = {
  name: string
  respawnSeconds: number
} & (
  | {
      type: 'health' | 'armor'
      amount: number
      /** The item never raises the value above this. */ limit: number
    }
  | { type: 'weapon' | 'ammo'; weapon: WeaponId }
)

const NORMAL_HEALTH = 100
const OVERHEAL = 200

export const ITEMS = {
  healthSmall: { type: 'health', name: 'HEALTH', amount: 5, limit: OVERHEAL, respawnSeconds: 20 },
  healthMedium: { type: 'health', name: 'HEALTH', amount: 25, limit: NORMAL_HEALTH, respawnSeconds: 25 },
  healthLarge: { type: 'health', name: 'HEALTH', amount: 50, limit: NORMAL_HEALTH, respawnSeconds: 35 },
  overcharge: { type: 'health', name: 'OVERCHARGE', amount: 100, limit: OVERHEAL, respawnSeconds: 60 },
  armorShard: { type: 'armor', name: 'ARMOR', amount: 5, limit: COMBAT.maxArmor, respawnSeconds: 20 },
  armorLight: { type: 'armor', name: 'LIGHT ARMOR', amount: 50, limit: COMBAT.maxArmor, respawnSeconds: 25 },
  armorHeavy: { type: 'armor', name: 'HEAVY ARMOR', amount: 100, limit: COMBAT.maxArmor, respawnSeconds: 40 },
  demolisher: { type: 'weapon', name: 'DEMOLISHER', weapon: 'demolisher', respawnSeconds: 5 },
  lancer: { type: 'weapon', name: 'LANCER', weapon: 'lancer', respawnSeconds: 5 },
  breacher: { type: 'weapon', name: 'BREACHER', weapon: 'breacher', respawnSeconds: 5 },
  arc9: { type: 'weapon', name: 'ARC-9', weapon: 'arc9', respawnSeconds: 5 },
  foundry: { type: 'weapon', name: 'FOUNDRY', weapon: 'foundry', respawnSeconds: 5 },
  riveterAmmo: { type: 'ammo', name: 'RIVETS', weapon: 'riveter', respawnSeconds: 20 },
  demolisherAmmo: { type: 'ammo', name: 'CHARGES', weapon: 'demolisher', respawnSeconds: 25 },
  lancerAmmo: { type: 'ammo', name: 'LANCES', weapon: 'lancer', respawnSeconds: 25 },
  breacherAmmo: { type: 'ammo', name: 'SHELLS', weapon: 'breacher', respawnSeconds: 25 },
  arc9Ammo: { type: 'ammo', name: 'CELLS', weapon: 'arc9', respawnSeconds: 25 },
  foundryAmmo: { type: 'ammo', name: 'INGOTS', weapon: 'foundry', respawnSeconds: 25 },
} as const satisfies Record<string, ItemDefinition>

export type ItemId = keyof typeof ITEMS

/** Whether an item is of any use with this arsenal. */
export function isStocked(id: ItemId, { items, unlimitedAmmo }: Arsenal): boolean {
  const { type } = ITEMS[id]
  if (type === 'health' || type === 'armor') return items !== 'none'
  return items === 'all' && !(type === 'ammo' && unlimitedAmmo)
}
