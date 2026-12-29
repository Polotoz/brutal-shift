import { COMBAT, isStocked, ITEMS, NORMAL_ARSENAL, type Arsenal } from '../configuration/combat.ts'
import type { MovementConfig } from '../configuration/movement.ts'
import { WEAPON_IDS, WEAPONS, type WeaponDefinition, type WeaponId } from '../configuration/weapons.ts'
import type { ItemSpawn, TrainingTarget } from '../maps/types.ts'
import type { PlayerInput, PlayerState } from '../movement/state.ts'
import type { Level } from '../simulation/level.ts'
import { addScaled, fromTuple, length, normalize, subtract, vec3, type Vec3 } from '../types/vec3.ts'
import { collectItem, createFighter, takeDamage, type Fighter } from './fighter.ts'
import { castRayOnBody, distanceToBody, type Body } from './hitVolume.ts'

/** Everything a client may ask for during one tick. */
export interface PlayerCommand extends PlayerInput {
  /** Radians, positive looks up. */
  pitch: number
  fire: boolean
  /** Weapon to switch to, or null to keep the current one. */
  weapon: WeaponId | null
}

export interface Projectile {
  id: number
  weapon: WeaponId
  position: Vec3
  /** Unit vector. */
  direction: Vec3
  speed: number
  /** Seconds since it was fired. */
  age: number
}

/** Someone who fights: a player and everything combat knows about them. */
export interface Combatant {
  readonly id: string
  player: PlayerState
  fighter: Fighter
  /** Their projectiles advance with their own commands, which makes blast jumps predictable. */
  projectiles: Projectile[]
}

/** An opponent who can be hit, standing on `feet`. */
export interface Rival {
  combatant: Combatant
  feet: Vec3
}

export interface Target {
  readonly definition: TrainingTarget
  health: number
  /** Seconds before it comes back, 0 while standing. */
  respawnIn: number
}

export interface Item {
  readonly spawn: ItemSpawn
  /** Seconds before it comes back, 0 while available. */
  respawnIn: number
}

/** End of the path of a pellet. `normal` is null when it hit a target or nothing. */
export interface Impact {
  end: Vec3
  normal: Vec3 | null
}

export type CombatEvent =
  | { type: 'fired'; weapon: WeaponId }
  /** The trigger was pulled without any ammunition left. */
  | { type: 'dry' }
  | { type: 'switched'; weapon: WeaponId }
  /** A hitscan shot, with one impact per pellet. */
  | { type: 'shot'; weapon: WeaponId; impacts: Impact[] }
  | { type: 'explosion'; id: number; weapon: WeaponId; position: Vec3; normal: Vec3 | null }
  | {
      type: 'targetHit'
      weapon: WeaponId
      target: Target
      damage: number
      knockback: Vec3
      destroyed: boolean
    }
  | { type: 'targetReturned'; target: Target }
  | {
      type: 'playerHit'
      weapon: WeaponId
      victim: Combatant
      damage: number
      /** Where the damage came from. */
      from: Vec3
      killed: boolean
    }
  /** `from` is where the damage came from. */
  | { type: 'hurt'; health: number; armor: number; from: Vec3 }
  | { type: 'collected'; item: Item }
  | { type: 'itemReturned'; item: Item }
  | { type: 'killed'; weapon: WeaponId }

/** Options of the training mode, read live on every tick. */
export interface TrainingRules {
  /** Every weapon, without consuming ammunition. */
  fullArsenal: boolean
  invulnerable: boolean
}

export const TARGET_HEIGHT = 1.8
export const TARGET_RADIUS = 0.38

const PROJECTILE_LIFETIME = 10
/** Makes projectiles slightly thicker than a point against bodies only. */
const PROJECTILE_RADIUS = 0.08
/** Explosions happen this far from the surface, so that the surface does not block them. */
const EXPLOSION_OFFSET = 0.05
/** Raises the point pushed by explosions, so that blasts lift more than they shove. */
const BLAST_LIFT = 0.3
const DRY_COOLDOWN = 0.35
const ITEM_REACH = 0.9
const EPSILON = 1e-6
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

export function viewDirection(yaw: number, pitch: number): Vec3 {
  const flat = Math.cos(pitch)
  return vec3(-Math.sin(yaw) * flat, Math.sin(pitch), -Math.cos(yaw) * flat)
}

/** One pellet in the center, the others evenly spread over a disc: learnable, never random. */
export function pelletDirections(yaw: number, pitch: number, count: number, spreadDegrees: number): Vec3[] {
  const forward = viewDirection(yaw, pitch)
  const right = vec3(Math.cos(yaw), 0, -Math.sin(yaw))
  const up = viewDirection(yaw, pitch + Math.PI / 2)
  const reach = Math.tan((spreadDegrees * Math.PI) / 180)
  return Array.from({ length: count }, (_, i) => {
    const radius = reach * Math.sqrt(i / (count - 1))
    const angle = i * GOLDEN_ANGLE
    const direction = addScaled({ ...forward }, right, Math.cos(angle) * radius)
    return normalize(addScaled(direction, up, Math.sin(angle) * radius))
  })
}

/** Feet position of a target at a given combat time. */
export function targetPosition({ position, moveTo, period }: TrainingTarget, time: number): Vec3 {
  const start = fromTuple(position)
  if (!moveTo || !period) return start
  const progress = (1 - Math.cos((time / period) * Math.PI * 2)) / 2
  return addScaled(start, subtract(fromTuple(moveTo), fromTuple(position)), progress)
}

/** Weapons, projectiles, targets and items of a level. Runs headless, right after Level.tick. */
export class Combat {
  readonly rules: TrainingRules = { fullArsenal: false, invulnerable: false }
  projectiles: Projectile[] = []
  readonly targets: Target[]
  readonly items: Item[]
  readonly arsenal: Readonly<Arsenal>
  /** Seconds simulated, drives moving targets. */
  time = 0
  /**
   * Opponents of someone. Instant shots ask for them where the shooter saw them (`rewound`),
   * explosions where they are.
   */
  rivalsOf: (self: Combatant, rewound: boolean) => readonly Rival[] = () => []
  private readonly level: Level
  private readonly movement: MovementConfig
  private nextProjectileId = 1
  private events: CombatEvent[] = []

  constructor(
    level: Level,
    movement: MovementConfig,
    targets: readonly TrainingTarget[] = level.map.targets,
    arsenal: Readonly<Arsenal> = NORMAL_ARSENAL,
  ) {
    this.arsenal = arsenal
    this.level = level
    this.movement = movement
    this.targets = targets.map((definition) => ({
      definition,
      health: definition.health,
      respawnIn: 0,
    }))
    this.items = level.map.items
      .filter(({ item }) => isStocked(item, arsenal))
      .map((spawn) => ({ spawn, respawnIn: 0 }))
  }

  reset(): void {
    this.projectiles = []
    this.time = 0
    for (const item of this.items) item.respawnIn = 0
    for (const target of this.targets) {
      target.respawnIn = 0
      target.health = target.definition.health
    }
  }

  /** Someone who has just appeared. */
  createFighter(): Fighter {
    return createFighter(this.arsenal.weapon, this.arsenal.armor)
  }

  get unlimitedAmmo(): boolean {
    return this.arsenal.unlimitedAmmo || this.rules.fullArsenal
  }

  owns(fighter: Fighter, weapon: WeaponId): boolean {
    return this.rules.fullArsenal || fighter.owned[weapon]
  }

  canFire(fighter: Fighter, weapon: WeaponId): boolean {
    return this.owns(fighter, weapon) && (this.unlimitedAmmo || fighter.ammo[weapon] > 0)
  }

  /**
   * One tick for someone alone in the level. Mutates both states. The level keeps running around a
   * dead fighter, who can no longer act.
   */
  tick(player: PlayerState, fighter: Fighter, command: PlayerCommand, dt: number): CombatEvent[] {
    const self: Combatant = { id: '', player, fighter, projectiles: this.projectiles }
    const events = [
      ...this.advance(dt),
      ...this.act(self, command, dt, this.nextProjectileId++),
      ...this.collect(self, command),
    ]
    this.projectiles = self.projectiles
    return events
  }

  /** One tick of one combatant: weapon and projectiles. `shotId` identifies what is fired. */
  act(self: Combatant, command: PlayerCommand, dt: number, shotId: number): CombatEvent[] {
    this.events = []
    if (self.fighter.health > 0) this.operateWeapon(self, command, dt, shotId)
    this.advanceProjectiles(self, dt)
    return this.events
  }

  /** One tick of what belongs to nobody: targets and items coming back. */
  advance(dt: number): CombatEvent[] {
    this.events = []
    this.time += dt
    for (const target of this.targets) {
      if (target.respawnIn <= 0) continue
      target.respawnIn = Math.max(0, target.respawnIn - dt)
      if (target.respawnIn > 0) continue
      target.health = target.definition.health
      this.events.push({ type: 'targetReturned', target })
    }
    for (const item of this.items) {
      if (item.respawnIn <= 0) continue
      item.respawnIn = Math.max(0, item.respawnIn - dt)
      if (item.respawnIn === 0) this.events.push({ type: 'itemReturned', item })
    }
    return this.events
  }

  private operateWeapon(self: Combatant, command: PlayerCommand, dt: number, shotId: number): void {
    const { player, fighter } = self
    fighter.cooldown -= dt
    if (command.weapon && this.owns(fighter, command.weapon)) fighter.nextWeapon = command.weapon
    // The full arsenal can be switched off while holding a weapon that was never found.
    if (!this.owns(fighter, fighter.weapon)) fighter.nextWeapon = this.arsenal.weapon
    if (fighter.cooldown > EPSILON) return
    // While firing without a pause, what was left of the last tick counts for the next shot: rates
    // that are not a whole number of ticks stay exact.
    const late = fighter.cooldown > EPSILON - dt ? fighter.cooldown : 0
    fighter.cooldown = 0

    const { nextWeapon } = fighter
    fighter.nextWeapon = null
    if (nextWeapon && nextWeapon !== fighter.weapon) {
      fighter.weapon = nextWeapon
      fighter.cooldown = WEAPONS[nextWeapon].switchSeconds
      this.events.push({ type: 'switched', weapon: nextWeapon })
      return
    }
    if (!command.fire) return

    const { weapon } = fighter
    if (!this.canFire(fighter, weapon)) {
      fighter.cooldown = DRY_COOLDOWN
      fighter.nextWeapon = WEAPON_IDS.find((id) => this.canFire(fighter, id)) ?? null
      this.events.push({ type: 'dry' })
      return
    }
    const definition = WEAPONS[weapon]
    fighter.cooldown = definition.cooldown + late
    if (!this.unlimitedAmmo) fighter.ammo[weapon]--
    this.events.push({ type: 'fired', weapon })

    const origin = vec3(player.position.x, player.position.y + this.movement.eyeHeight, player.position.z)
    const direction = viewDirection(command.yaw, command.pitch)
    const { fire } = definition
    if (fire.mode === 'projectile') {
      self.projectiles.push({ id: shotId, weapon, position: origin, direction, speed: fire.speed, age: 0 })
      return
    }
    const pellets = fire.mode === 'hitscan' && fire.pellets
    const directions = pellets
      ? pelletDirections(command.yaw, command.pitch, pellets.count, pellets.spreadDegrees)
      : [direction]
    this.fireHitscan(self, weapon, definition, origin, direction, directions, fire.range)
  }

  private fireHitscan(
    self: Combatant,
    weapon: WeaponId,
    { damage, knockback }: WeaponDefinition,
    origin: Vec3,
    aim: Vec3,
    directions: Vec3[],
    range: number,
  ): void {
    const rivals = this.rivalsOf(self, true)
    const hits = new Map<Target | Rival, number>()
    const impacts = directions.map((direction): Impact => {
      const wall = this.level.world.castRay(origin, direction, range)
      const hit = this.nearestVictim(rivals, origin, direction, wall?.distance ?? range, 0)
      if (hit) hits.set(hit.victim, (hits.get(hit.victim) ?? 0) + 1)
      return {
        end: addScaled({ ...origin }, direction, hit?.distance ?? wall?.distance ?? range),
        normal: hit ? null : (wall?.normal ?? null),
      }
    })
    this.events.push({ type: 'shot', weapon, impacts })
    // Pellets of one shot add up into one hit.
    for (const [victim, count] of hits) {
      if (isRival(victim)) this.damageRival(weapon, victim, damage * count, origin, aim, knockback * count)
      else this.damageTarget(weapon, victim, damage * count, aim, knockback * count)
    }
  }

  private nearestVictim(
    rivals: readonly Rival[],
    origin: Vec3,
    direction: Vec3,
    range: number,
    margin: number,
  ): { victim: Target | Rival; distance: number } | null {
    let best: { victim: Target | Rival; distance: number } | null = null
    const check = (victim: Target | Rival, body: Body) => {
      const distance = castRayOnBody(origin, direction, { ...body, radius: body.radius + margin })
      if (distance !== null && distance <= (best?.distance ?? range)) best = { victim, distance }
    }
    for (const target of this.targets) if (target.respawnIn <= 0) check(target, this.targetBody(target))
    for (const rival of rivals) check(rival, this.playerBody(rival.feet))
    return best
  }

  private playerBody(feet: Vec3): Body {
    return { feet, height: this.movement.height, radius: this.movement.radius }
  }

  private targetBody({ definition }: Target): Body {
    return { feet: targetPosition(definition, this.time), height: TARGET_HEIGHT, radius: TARGET_RADIUS }
  }

  private advanceProjectiles(self: Combatant, dt: number): void {
    if (self.projectiles.length === 0) return
    const rivals = this.rivalsOf(self, false)
    self.projectiles = self.projectiles.filter((projectile) => {
      const { position, direction, speed } = projectile
      projectile.age += dt
      const travel = speed * dt
      const wall = this.level.world.castRay(position, direction, travel)
      const hit = this.nearestVictim(rivals, position, direction, wall?.distance ?? travel, PROJECTILE_RADIUS)
      const distance = hit?.distance ?? wall?.distance
      if (distance === undefined) {
        addScaled(position, direction, travel)
        return projectile.age < PROJECTILE_LIFETIME
      }
      addScaled(position, direction, distance)
      if (hit) addScaled(position, direction, -EXPLOSION_OFFSET)
      else addScaled(position, wall!.normal, EXPLOSION_OFFSET)
      this.explode(self, projectile, rivals, hit ? null : wall!.normal, hit?.victim ?? null)
      return false
    })
  }

  private explode(
    { player, fighter }: Combatant,
    { id, weapon, position, direction }: Projectile,
    rivals: readonly Rival[],
    normal: Vec3 | null,
    direct: Target | Rival | null,
  ): void {
    const { damage, knockback, fire } = WEAPONS[weapon]
    if (fire.mode !== 'projectile') return
    this.events.push({ type: 'explosion', id, weapon, position: { ...position }, normal })
    if (direct && !isRival(direct)) this.damageTarget(weapon, direct, damage, direction, knockback)

    for (const target of this.targets) {
      if (target === direct || target.respawnIn > 0) continue
      const body = this.targetBody(target)
      const strength = this.blastStrength(position, body, fire.splashRadius)
      if (strength > 0) {
        this.damageTarget(
          weapon,
          target,
          damage * strength,
          blastDirection(position, body),
          knockback * strength,
        )
      }
    }

    for (const rival of rivals) {
      const body = this.playerBody(rival.feet)
      const strength = rival === direct ? 1 : this.blastStrength(position, body, fire.splashRadius)
      if (strength <= 0) continue
      const push = blastDirection(position, body)
      this.damageRival(weapon, rival, damage * strength, position, push, knockback * strength)
      if (push.y > 0) rival.combatant.player.grounded = false
    }

    const body = this.playerBody(player.position)
    const strength = this.blastStrength(position, body, fire.splashRadius)
    if (strength <= 0) return
    const push = blastDirection(position, body)
    addScaled(player.velocity, push, knockback * strength)
    // Leaving the ground at once keeps friction and ground snapping from eating the push.
    if (push.y > 0) player.grounded = false
    const points = this.arsenal.selfDamage ? Math.round(damage * strength * fire.selfDamage) : 0
    if (points <= 0 || this.rules.invulnerable || fighter.health <= 0) return
    this.events.push({ type: 'hurt', ...takeDamage(fighter, points), from: { ...position } })
    if (fighter.health <= 0) this.events.push({ type: 'killed', weapon })
  }

  /** 1 at the center, 0 at `reach` or behind cover. */
  private blastStrength(center: Vec3, body: Body, reach: number): number {
    const strength = Math.min(1, 1 - distanceToBody(center, body) / reach)
    if (strength <= 0) return 0
    const isExposed = [0.1, 0.5, 0.9].some((share) => {
      const path = subtract(vec3(body.feet.x, body.feet.y + body.height * share, body.feet.z), center)
      const distance = length(path)
      return distance < EPSILON || !this.level.world.castRay(center, normalize(path), distance)
    })
    return isExposed ? strength : 0
  }

  private damageTarget(
    weapon: WeaponId,
    target: Target,
    damage: number,
    direction: Vec3,
    knockback: number,
  ): void {
    const points = Math.round(damage)
    if (points <= 0) return
    target.health -= points
    const destroyed = target.health <= 0
    if (destroyed) target.respawnIn = COMBAT.targetRespawnSeconds
    const push = addScaled(vec3(), direction, knockback)
    this.events.push({ type: 'targetHit', weapon, target, damage: points, knockback: push, destroyed })
  }

  private damageRival(
    weapon: WeaponId,
    { combatant: victim }: Rival,
    damage: number,
    from: Vec3,
    direction: Vec3,
    knockback: number,
  ): void {
    const { health, armor } = victim.fighter
    const points = this.arsenal.oneHit ? health + armor : Math.round(damage)
    if (points <= 0 || health <= 0) return
    takeDamage(victim.fighter, points)
    addScaled(victim.player.velocity, direction, knockback)
    const killed = victim.fighter.health <= 0
    this.events.push({ type: 'playerHit', weapon, victim, damage: points, from: { ...from }, killed })
  }

  /** Picks up the items within reach. */
  collect({ player, fighter }: Combatant, command: PlayerCommand): CombatEvent[] {
    this.events = []
    if (fighter.health <= 0) return this.events
    for (const item of this.items) {
      if (item.respawnIn > 0) continue
      const [x, y, z] = item.spawn.position
      const rise = y - player.position.y
      if (rise < -1 || rise > this.movement.height) continue
      if (Math.hypot(player.position.x - x, player.position.z - z) > ITEM_REACH) continue
      const definition = ITEMS[item.spawn.item]
      const isNewWeapon = definition.type === 'weapon' && !fighter.owned[definition.weapon]
      if (!collectItem(fighter, definition)) continue
      item.respawnIn = definition.respawnSeconds
      // Never take a weapon out of the hands of someone who is firing.
      if (isNewWeapon && !command.fire) fighter.nextWeapon = definition.weapon
      this.events.push({ type: 'collected', item })
    }
    return this.events
  }
}

const isRival = (victim: Target | Rival): victim is Rival => 'combatant' in victim

const blastDirection = (center: Vec3, { feet, height }: Body): Vec3 =>
  normalize(subtract(vec3(feet.x, feet.y + height / 2 + BLAST_LIFT, feet.z), center))
