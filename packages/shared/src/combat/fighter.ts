import { COMBAT, type ItemDefinition } from '../configuration/combat.ts'
import { WEAPON_IDS, WEAPONS, type WeaponId } from '../configuration/weapons.ts'

/** Everything combat needs to know about a player, besides PlayerState. */
export interface Fighter {
  health: number
  armor: number
  weapon: WeaponId
  /** Weapon to switch to as soon as the current one has finished firing. */
  nextWeapon: WeaponId | null
  owned: Record<WeaponId, boolean>
  ammo: Record<WeaponId, number>
  /** Seconds before the next shot, whether after firing or after switching weapons. */
  cooldown: number
}

const perWeapon = <T>(value: (id: WeaponId) => T) =>
  Object.fromEntries(WEAPON_IDS.map((id) => [id, value(id)])) as Record<WeaponId, T>

export const createFighter = (
  weapon: WeaponId = COMBAT.startingWeapon,
  armor: number = COMBAT.startingArmor,
): Fighter => ({
  health: COMBAT.startingHealth,
  armor,
  weapon,
  nextWeapon: null,
  owned: perWeapon((id) => id === weapon),
  ammo: perWeapon((id) => (id === weapon ? WEAPONS[id].ammo.initial : 0)),
  cooldown: 0,
})

/** Leaves this weapon only, ready after the usual time. Does nothing if it is the case already. */
export function rearm(fighter: Fighter, weapon: WeaponId): void {
  if (fighter.weapon === weapon && fighter.owned[weapon]) return
  fighter.owned = perWeapon((id) => id === weapon)
  fighter.weapon = weapon
  fighter.nextWeapon = null
  fighter.cooldown = WEAPONS[weapon].switchSeconds
}

/** Applies whole points of damage, armor first. Returns what each of them lost. */
export function takeDamage(fighter: Fighter, damage: number): { health: number; armor: number } {
  const armor = Math.min(fighter.armor, Math.ceil(damage * COMBAT.armorAbsorption))
  const health = damage - armor
  fighter.armor -= armor
  fighter.health -= health
  return { health, armor }
}

/** Gives an item to a fighter. Returns false, changing nothing, when it would be wasted. */
export function collectItem(fighter: Fighter, item: ItemDefinition): boolean {
  if (!('weapon' in item)) {
    if (fighter[item.type] >= item.limit) return false
    fighter[item.type] = Math.min(item.limit, fighter[item.type] + item.amount)
    return true
  }
  const { weapon } = item
  const { initial, pickup, max } = WEAPONS[weapon].ammo
  const isNew = item.type === 'weapon' && !fighter.owned[weapon]
  if (!isNew && fighter.ammo[weapon] >= max) return false
  fighter.ammo[weapon] = Math.min(max, fighter.ammo[weapon] + (isNew ? initial : pickup))
  if (isNew) fighter.owned[weapon] = true
  return true
}

/** Next owned weapon in slot order, skipping the empty ones. `step` is 1 or -1. */
export function neighborWeapon(
  current: WeaponId,
  step: 1 | -1,
  isUsable: (id: WeaponId) => boolean,
): WeaponId {
  const start = WEAPON_IDS.indexOf(current)
  for (let i = 1; i < WEAPON_IDS.length; i++) {
    const id = WEAPON_IDS[(start + step * i + WEAPON_IDS.length * i) % WEAPON_IDS.length]!
    if (isUsable(id)) return id
  }
  return current
}
