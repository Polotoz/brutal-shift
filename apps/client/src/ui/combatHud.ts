import {
  COMBAT,
  ITEMS,
  WEAPON_IDS,
  WEAPONS,
  type Combat,
  type CombatEvent,
  type Fighter,
  type ItemDefinition,
  type RespawnRule,
  type Vec3,
  type WeaponId,
} from '@brutal-shift/shared'
import type { Settings } from '../settings/settings.ts'
import type { DeathCause } from '../player/trainingSession.ts'
import { CombatFeed } from './combatFeed.ts'
import { element, setText } from './element.ts'

const REFRESH_SECONDS = 1 / 30
const HIT_SECONDS = 0.16
/** Hits closer than this add up into one number. */
const COMBO_SECONDS = 0.7
const FEED_SECONDS = 1.8
const HURT_SECONDS = 0.9
const LOW_HEALTH = 30
/** Share of the ammunition coming with a weapon below which the counter turns red. */
const LOW_AMMO = 0.25

/** The fight as its player must see it. */
export interface CombatView {
  fighter: Fighter
  combat: Combat
  deadFor: number | null
  respawn: RespawnRule
  /** Shown at the top of the screen. */
  time: string
  score: string
}

interface Slot {
  root: HTMLElement
  ammo: HTMLElement
}

/** Health, armor, weapons and combat feedback. Plain DOM, like Hud. */
export class CombatHud {
  private readonly health: HTMLElement
  private readonly armor: HTMLElement
  private readonly weapon: HTMLElement
  private readonly ammo: HTMLElement
  private readonly slots: Record<WeaponId, Slot>
  private readonly hit: HTMLElement
  private readonly damage: HTMLElement
  private readonly feed: HTMLElement
  private readonly flash: HTMLElement
  private readonly source: HTMLElement
  private readonly combatFeed: CombatFeed
  private readonly time: HTMLElement
  private readonly score: HTMLElement
  private readonly death: HTMLElement
  private readonly deathCause: HTMLElement
  private readonly deathHint: HTMLElement
  private nickname = ''
  private elapsed = REFRESH_SECONDS
  private hitLeft = 0
  private comboLeft = 0
  private combo = 0
  private feedLeft = 0
  private hurtLeft = 0
  private flashEnabled = true

  constructor(root: HTMLElement) {
    this.flash = element('hurt-flash', root)
    this.source = element('hurt-source', root)
    this.hit = element('hit-marker', root)
    this.damage = element('hit-damage', root)
    this.feed = element('item-feed', root)
    this.combatFeed = new CombatFeed(root)

    const match = element('match', root)
    this.time = element('match-time', match)
    this.score = element('match-score', match)

    this.death = element('death', root)
    this.death.hidden = true
    this.deathCause = element('death-cause', this.death)
    this.deathHint = element('death-hint', this.death)

    const vitals = element('vitals', root)
    const stat = (name: string) => {
      const box = element(`vital vital-${name}`, vitals)
      const value = element('vital-value', box)
      element('vital-label', box, name.toUpperCase())
      return value
    }
    this.health = stat('health')
    this.armor = stat('armor')

    const arsenal = element('arsenal', root)
    const slots = element('weapon-slots', arsenal)
    this.slots = Object.fromEntries(
      WEAPON_IDS.map((id) => {
        const slot = element('weapon-slot', slots)
        element('slot-name', slot, WEAPONS[id].name)
        return [id, { root: slot, ammo: element('slot-ammo', slot) }]
      }),
    ) as Record<WeaponId, Slot>
    this.weapon = element('weapon-name', arsenal)
    this.ammo = element('ammo-value', arsenal)
  }

  configure({ showDamageNumbers, damageFlash, nickname }: Settings): void {
    this.nickname = nickname || 'OPERATOR'
    this.damage.hidden = !showDamageNumbers
    this.flashEnabled = damageFlash
  }

  /** Death alone in the training level. */
  showTrainingDeath(cause: DeathCause): void {
    if (cause === 'command') {
      this.addKill(this.nickname, 'KILL', 'SELF', true)
      this.showDeath('TERMINATED')
    } else this.showAccident(cause === 'pit' ? null : cause, this.nickname, true)
  }

  /** Someone died alone. Without a weapon, the pit did it. */
  showAccident(weapon: WeaponId | null, name: string, isSelf: boolean): void {
    if (weapon) this.addKill(name, WEAPONS[weapon].name, 'SELF', isSelf)
    else this.addKill('THE PIT', 'FALL', name, isSelf)
    if (isSelf) this.showDeath(weapon ? `KILLED BY YOUR OWN ${WEAPONS[weapon].name}` : 'LOST IN THE PIT')
  }

  showKill(killer: string, weapon: WeaponId | null, victim: string, isSelf: boolean): void {
    this.addKill(killer, weapon ? WEAPONS[weapon].name : 'THE PIT', victim, isSelf)
    if (isSelf) this.showDeath(`KILLED BY ${killer}`)
  }

  /** The local player hit something. */
  showHit(damage: number, isFatal: boolean): void {
    this.combo = (this.comboLeft > 0 ? this.combo : 0) + damage
    this.comboLeft = COMBO_SECONDS
    this.hitLeft = isFatal ? HIT_SECONDS * 2 : HIT_SECONDS
    this.hit.classList.toggle('fatal', isFatal)
    setText(this.damage, String(this.combo))
  }

  private addKill(from: string, means: string, to: string, isOwnDeath: boolean): void {
    this.combatFeed.add(from, means, to, isOwnDeath)
  }

  private showDeath(text: string): void {
    setText(this.deathCause, text)
    this.death.hidden = false
  }

  hideDeath(): void {
    this.death.hidden = true
    this.hurtLeft = 0
  }

  clear(): void {
    this.combatFeed.clear()
    this.comboLeft = this.feedLeft = this.hurtLeft = this.hitLeft = 0
  }

  /** `position` and `yaw` are those of the player. */
  handle(event: CombatEvent, position: Vec3, yaw: number): void {
    if (event.type === 'targetHit') {
      this.showHit(event.damage, event.destroyed)
      if (event.destroyed) this.addKill(this.nickname, WEAPONS[event.weapon].name, 'TARGET', false)
    } else if (event.type === 'collected') {
      const item: ItemDefinition = ITEMS[event.item.spawn.item]
      const amount =
        'amount' in item ? item.amount : item.type === 'ammo' ? WEAPONS[item.weapon].ammo.pickup : 0
      setText(this.feed, amount ? `+${amount} ${item.name}` : item.name)
      this.feedLeft = FEED_SECONDS
    } else if (event.type === 'hurt') {
      this.hurtLeft = HURT_SECONDS
      const dx = event.from.x - position.x
      const dz = event.from.z - position.z
      const ahead = -Math.sin(yaw) * dx - Math.cos(yaw) * dz
      const side = Math.cos(yaw) * dx - Math.sin(yaw) * dz
      // Straight under the player there is no meaningful direction to show.
      const isBelow = Math.hypot(dx, dz) < 0.4
      this.source.style.setProperty('--angle', `${isBelow ? Math.PI : Math.atan2(side, ahead)}rad`)
    }
  }

  update(dt: number, { fighter, combat, deadFor, respawn, time, score }: CombatView): void {
    this.combatFeed.update(dt)
    this.hitLeft -= dt
    this.comboLeft -= dt
    this.feedLeft -= dt
    this.hurtLeft -= dt
    this.hit.style.opacity = this.hitLeft > 0 ? '1' : '0'
    this.damage.style.opacity = fade(this.comboLeft, 0.3)
    this.feed.style.opacity = fade(this.feedLeft, 0.4)
    this.source.style.opacity = fade(this.hurtLeft, HURT_SECONDS)
    this.flash.style.opacity = this.flashEnabled ? fade(this.hurtLeft - 0.4, 0.5) : '0'

    this.elapsed += dt
    // Paused frames have no duration, yet must show the state in which the game was paused.
    if (dt > 0 && this.elapsed < REFRESH_SECONDS) return
    this.elapsed %= REFRESH_SECONDS

    setText(this.time, time)
    setText(this.score, score)
    if (deadFor !== null) {
      const { earliest, automatic } = respawn
      setText(
        this.deathHint,
        deadFor < earliest
          ? 'SIGNAL LOST'
          : `FIRE OR JUMP TO RETURN   ${Math.max(1, Math.ceil(automatic - deadFor))}`,
      )
    }

    const { health, armor, weapon, ammo } = fighter
    setText(this.health, String(Math.max(0, health)))
    setText(this.armor, String(armor))
    this.health.parentElement!.classList.toggle('low', health <= LOW_HEALTH)
    this.health.parentElement!.classList.toggle('over', health > COMBAT.startingHealth)
    this.armor.parentElement!.classList.toggle('empty', armor === 0)
    const unlimited = combat.unlimitedAmmo
    setText(this.weapon, WEAPONS[weapon].name)
    setText(this.ammo, unlimited ? '∞' : String(ammo[weapon]))
    this.ammo.classList.toggle('low', !unlimited && ammo[weapon] <= WEAPONS[weapon].ammo.initial * LOW_AMMO)
    for (const id of WEAPON_IDS) {
      const slot = this.slots[id]
      slot.root.classList.toggle('owned', combat.owns(fighter, id))
      slot.root.classList.toggle('current', id === weapon)
      setText(slot.ammo, unlimited ? '∞' : String(ammo[id]))
    }
  }
}

/** Fully visible, then fading during the last `seconds`. */
const fade = (left: number, seconds: number): string => Math.max(0, Math.min(1, left / seconds)).toFixed(2)
