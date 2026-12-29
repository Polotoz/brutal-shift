import {
  BOT_WEAPONS,
  DEFAULT_MOVEMENT,
  ITEMS,
  NETWORK,
  quantizeCommand,
  TICK_SECONDS,
  vec3,
  viewDirection,
  WEAPON_IDS,
  WEAPONS,
  type BotSkill,
  type Command,
  type Fighter,
  type Item,
  type Vec3,
  type WeaponId,
} from '@brutal-shift/shared'
import type { ArenaGame, ArenaPlayer } from '../game/arenaGame.ts'
import { TICKS_PER_STEP } from '../game/commandQueue.ts'
import { LINK, type Link, type Navigation } from './navigation.ts'

const STEP_SECONDS = 1 / NETWORK.serverRate
/** Decisions are taken every so many steps, not all bots at once: 10 a second. */
const STEPS_PER_THOUGHT = 6
/** The way is checked every so many steps. */
const STEPS_PER_LOOK = 3
const { eyeHeight, radius } = DEFAULT_MOVEMENT

/** Half of what a bot sees at once, radians. */
const FIELD_OF_VIEW = (100 * Math.PI) / 180
/** Someone this close is noticed even behind, meters. */
const EARSHOT = 5
/** Seconds during which someone out of sight is still looked for. */
const MEMORY = 5
/** Seconds between two choices of destination, unless something happens. */
const GOAL_SECONDS = 2
/** Below this health, getting better comes before fighting. */
const WEAK = 45
/** Seconds during which a destination that could not be reached is ignored. */
const SULK = 12
/** Seconds of the current speed needed to stop. */
const BRAKING = 0.12
/** Seconds in the air after a jump. */
const HOP = 0.7
/** Among so many bots of a team, one stays near its flag. */
const BOTS_PER_GUARD = 3

/** What a bot knows about an opponent. */
interface Sighting {
  since: number
  lastSeen: number
  /** Where they were last seen. */
  position: Vec3
}

interface Goal {
  node: number
  position: Vec3
  item: Item | null
  isFlag?: boolean
}

/** Plays like anyone else: looks around, decides, then sends commands. Never touches the game directly. */
export class Bot {
  readonly player: ArenaPlayer
  private readonly game: ArenaGame
  private readonly navigation: Navigation
  private readonly skill: BotSkill
  private readonly phase: number
  private sequence = 0
  private spawns = -1
  private yaw = 0
  private pitch = 0

  private readonly sightings = new Map<string, Sighting>()
  private target: ArenaPlayer | null = null
  private goal: Goal | null = null
  private goalUntil = 0
  /** Destinations that could not be reached, and until when. */
  private readonly avoided = new Map<number, number>()

  private node: number | null = null
  private link: Link | null = null
  /** Where to walk, or null to stay in place. */
  private toward: Vec3 | null = null
  private jump = false
  /** On a long straight way. */
  private hurried = false
  private hopSide = 1
  private checkpoint = { position: vec3(), at: 0 }
  private unstuckUntil = 0

  private side = 1
  private sideUntil = 0
  private weapon: WeaponId | null = null
  /** Current mistake of the aim, radians. */
  private brakingUntil = 0
  private readonly slip = { yaw: 0, pitch: 0, wantedYaw: 0, wantedPitch: 0, until: 0 }

  constructor(game: ArenaGame, player: ArenaPlayer, navigation: Navigation, skill: BotSkill) {
    this.game = game
    this.player = player
    this.navigation = navigation
    this.skill = skill
    this.phase = player.seat
  }

  /** Call it before each step of the game. */
  play(): void {
    const { player, game } = this
    if (player.spawns !== this.spawns) this.reset()
    let command: Pick<Command, 'forward' | 'right' | 'jump' | 'fire'>
    if (player.revival) {
      // Pressed for a moment, then released: that is how one asks to come back.
      const asks = player.revival.deadFor > this.skill.reaction + 0.5 && (game.step + this.phase) % 20 === 0
      command = { forward: 0, right: 0, jump: asks, fire: false }
    } else {
      if ((game.step + this.phase) % STEPS_PER_THOUGHT === 0) this.think()
      if ((game.step + this.phase) % STEPS_PER_LOOK === 0) this.followRoute()
      command = this.act()
    }
    const commands: Command[] = []
    for (let i = 0; i < TICKS_PER_STEP; i++) {
      commands.push(
        quantizeCommand({
          ...command,
          sequence: ++this.sequence,
          weapon: this.weapon,
          yaw: this.yaw,
          pitch: this.pitch,
          seenAt: game.time,
        }),
      )
    }
    this.weapon = null
    player.queue.receive(commands)
  }

  private get position(): Vec3 {
    return this.player.combatant.player.position
  }

  private get fighter(): Fighter {
    return this.player.combatant.fighter
  }

  /** Just appeared somewhere. */
  private reset(): void {
    this.spawns = this.player.spawns
    this.yaw = this.player.spawnYaw
    this.pitch = 0
    this.target = null
    this.goal = null
    this.goalUntil = 0
    this.node = null
    this.link = null
    this.toward = null
    this.checkpoint = { position: { ...this.position }, at: this.game.time }
  }

  // --- Senses and decisions ---

  private think(): void {
    this.lookAround()
    this.chooseTarget()
    this.chooseWeapon()
    this.noticeBeingStuck()
    if (!this.goal || this.game.time > this.goalUntil || this.goal.item?.respawnIn) this.chooseGoal()
  }

  private lookAround(): void {
    const { time } = this.game
    const opponents = this.game.opponentsOf(this.player)
    const alive = new Set(opponents.map(({ combatant }) => combatant.id))
    for (const id of this.sightings.keys()) if (!alive.has(id)) this.sightings.delete(id)
    for (const opponent of opponents) {
      const { id, player } = opponent.combatant
      const known = this.sightings.get(id)
      const isTracked = known !== undefined && time - known.lastSeen < 0.5
      if (!this.notices(opponent, isTracked)) continue
      if (known) {
        if (!isTracked) known.since = time
        known.lastSeen = time
        known.position = { ...player.position }
      } else this.sightings.set(id, { since: time, lastSeen: time, position: { ...player.position } })
    }
  }

  private notices(opponent: ArenaPlayer, isTracked: boolean): boolean {
    const { position } = opponent.combatant.player
    const [x, z] = [position.x - this.position.x, position.z - this.position.z]
    const hit = this.player.wounds.get(opponent.combatant.id)
    const isWarned = isTracked || Math.hypot(x, z) < EARSHOT || (hit && this.game.time - hit.at < 1)
    if (!isWarned && Math.abs(turn(this.yaw, Math.atan2(-x, -z))) > FIELD_OF_VIEW) return false
    return this.canSee(vec3(position.x, position.y + 1.2, position.z)) || this.canSee(eyesOf(position))
  }

  private canSee(point: Vec3): boolean {
    const eyes = eyesOf(this.position)
    const path = vec3(point.x - eyes.x, point.y - eyes.y, point.z - eyes.z)
    const distance = Math.hypot(path.x, path.y, path.z)
    if (distance < 0.1) return true
    const direction = vec3(path.x / distance, path.y / distance, path.z / distance)
    return !this.game.level.world.castRay(eyes, direction, distance)
  }

  private chooseTarget(): void {
    const { time } = this.game
    let best: ArenaPlayer | null = null
    let closest = Infinity
    for (const [id, { since, lastSeen }] of this.sightings) {
      if (time - since < this.skill.reaction || time - lastSeen > 0.3) continue
      const opponent = this.game.players.get(id)!
      // Changing one's mind has a cost.
      const distance = distanceBetween(this.position, opponent.combatant.player.position)
      const rating = opponent === this.target ? distance * 0.6 : distance
      if (rating >= closest) continue
      closest = rating
      best = opponent
    }
    this.target = best
  }

  private chooseWeapon(): void {
    const { fighter } = this
    const { combat } = this.game
    const distance = this.target
      ? distanceBetween(this.position, this.target.combatant.player.position)
      : // Ready for a usual fight.
        12
    const rate = (id: WeaponId): number => {
      if (!combat.canFire(fighter, id)) return 0
      const { range, value } = BOT_WEAPONS[id]
      const outside = Math.max(range[0] - distance, distance - range[1], 0)
      return value / (1 + outside * 0.5)
    }
    const current = fighter.nextWeapon ?? fighter.weapon
    const best = WEAPON_IDS.reduce((a, b) => (rate(b) > rate(a) ? b : a), current)
    if (best !== current && rate(best) > rate(current) * 1.25) this.weapon = best
  }

  private chooseGoal(): void {
    const { time, combat } = this.game
    const start = this.node ?? this.navigation.nodeAt(this.position)
    if (start === null) return
    this.goalUntil = time + GOAL_SECONDS
    const current = this.goal
    let best: Goal | null = null
    let highest = 0.012
    const consider = (goal: Goal, value: number, ready = 0) => {
      if (value <= 0 || (this.avoided.get(goal.node) ?? 0) > time) return
      const seconds = this.navigation.routeTo(goal.node).seconds[start]!
      // Too early for an item that is not back yet.
      if (ready > seconds + 1.5) return
      const isSame = goal.item !== null && goal.item === current?.item
      const rating = (value / (Math.max(seconds, ready) + 2)) * (isSame ? 1.3 : 1)
      if (rating <= highest) return
      highest = rating
      best = goal
    }
    for (const item of combat.items) {
      if (item.respawnIn > 0 && !this.skill.timesItems) continue
      const value = this.valueOf(item)
      if (value <= 0) continue
      const [x, y, z] = item.spawn.position
      const position = vec3(x, y, z)
      const node = this.navigation.nodeAt(position)
      if (node !== null) consider({ node, position, item }, value, item.respawnIn)
    }
    const isWeak = this.fighter.health < WEAK && !combat.arsenal.oneHit
    for (const { lastSeen, position } of this.sightings.values()) {
      if (isWeak || time - lastSeen > MEMORY) continue
      const node = this.navigation.nodeAt(position)
      if (node !== null) consider({ node, position, item: null }, 0.6)
    }
    for (const [position, value] of this.flagErrands()) {
      const node = this.navigation.nodeAt(position)
      if (node !== null) consider({ node, position, item: null, isFlag: true }, value)
    }
    if (best) this.goal = best
    else if (!current || current.item || this.hasReached(current)) this.wander()
  }

  /** Where the flags of the match call, and how much that matters. Everyone knows where a flag lies. */
  private flagErrands(): [Vec3, number][] {
    const { flags } = this.game
    if (!flags) return []
    const { player } = this
    const own = flags.all[player.team]
    const other = flags.all[player.team === 0 ? 1 : 0]
    if (other.carrier === player) return [[own.home, 8]]
    const errands: [Vec3, number][] = []
    if (!own.isHome && !own.carrier) errands.push([own.position, 5])
    // Whoever took it must bring it there.
    if (own.carrier) errands.push([other.home, 1.5])
    const isGuard = this.rank % BOTS_PER_GUARD === BOTS_PER_GUARD - 1
    if (!other.carrier && (!isGuard || !other.isHome)) errands.push([other.position, 2.5])
    return errands
  }

  /** Among the bots of the team. */
  private get rank(): number {
    const { player, game } = this
    const mates = [...game.players.values()].filter(({ isBot, team }) => isBot && team === player.team)
    return mates.indexOf(player)
  }

  /** From 0 to about 2. */
  private valueOf({ spawn }: Item): number {
    const { fighter } = this
    const item = ITEMS[spawn.item]
    if (item.type === 'health' || item.type === 'armor') {
      const gain = Math.min(item.amount, item.limit - fighter[item.type]) / 100
      return item.type === 'health' && fighter.health < WEAK ? gain * 4 : gain
    }
    const { weapon } = item
    if (item.type === 'weapon' && !fighter.owned[weapon]) return BOT_WEAPONS[weapon].value
    if (!fighter.owned[weapon]) return 0
    const { max, pickup } = WEAPONS[weapon].ammo
    const missing = max - fighter.ammo[weapon]
    return missing < pickup ? 0 : 0.3 * (missing / max) ** 2
  }

  /** Anywhere players appear, which covers every map, or one side of it with flags. */
  private wander(): void {
    const spawns = this.game.spawnsOf(this.player.team)
    const [x, y, z] = spawns[Math.floor(Math.random() * spawns.length)]!.position
    const position = vec3(x, y, z)
    const node = this.navigation.nodeAt(position)
    this.goal = node === null ? null : { node, position, item: null }
    this.goalUntil = this.game.time + GOAL_SECONDS * 4
  }

  private hasReached({ position }: Goal): boolean {
    return Math.abs(position.y - this.position.y) < 1.5 && flatDistance(position, this.position) < 0.8
  }

  // --- Movement ---

  /** Finds the next place to walk to. */
  private followRoute(): void {
    const { grounded } = this.player.combatant.player
    // What was decided on the ground is seen through.
    if (!grounded || !this.goal) return
    this.jump = false
    this.hurried = false
    this.node = this.navigation.nodeAt(this.position) ?? this.node
    if (this.node === null) return
    const { nodes } = this.navigation
    if (this.node === this.goal.node) {
      this.link = null
      this.toward = this.goal.position
      if (this.hasReached(this.goal)) {
        this.toward = null
        // Waiting for an item is the point of knowing when it comes back.
        if (!this.goal.item) this.goal = null
      }
      return
    }
    const route = this.navigation.routeTo(this.goal.node)
    const linkOf = (node: number) => nodes[node]!.links[route.link[node]!] ?? null
    this.link = linkOf(this.node)
    if (!this.link) {
      this.goal = null
      return
    }
    const { kind, toward } = this.link
    this.toward = toward
    if (kind === LINK.jump) {
      const { position } = nodes[this.node]!
      const { velocity } = this.player.combatant.player
      const [x, z] = [toward.x - this.position.x, toward.z - this.position.z]
      const speed = (velocity.x * x + velocity.z * z) / Math.hypot(x, z)
      if (flatDistance(position, this.position) > 0.6) this.toward = position
      else this.jump = speed > 2.5
    }
    if (kind !== LINK.walk) return
    // Cuts the corners of the grid.
    const ahead = [this.node]
    while (ahead.length < 20) {
      const next = linkOf(ahead.at(-1)!)
      if (next?.kind !== LINK.walk) break
      ahead.push(next.to)
    }
    for (const count of [19, 12, 7, 4, 2]) {
      const place = ahead[count]
      if (place === undefined || !this.navigation.isStraight(this.node, place)) continue
      this.toward = nodes[place]!.position
      this.hurried = this.skill.strafeJumps && count >= 12
      return
    }
  }

  private noticeBeingStuck(): void {
    const { time } = this.game
    if (time - this.checkpoint.at < 1) return
    const isStuck =
      this.toward && !this.target && distanceBetween(this.checkpoint.position, this.position) < 0.7
    this.checkpoint = { position: { ...this.position }, at: time }
    if (!isStuck || !this.goal) return
    this.avoided.set(this.goal.node, time + SULK)
    this.goal = null
    this.side = -this.side
    this.unstuckUntil = time + 0.4
  }

  private act(): Pick<Command, 'forward' | 'right' | 'jump' | 'fire'> {
    const { time } = this.game
    const { grounded } = this.player.combatant.player
    const fire = this.aim()
    if (time < this.unstuckUntil) return { ...this.keysToward(this.yaw + this.side * 2), jump: true, fire }
    // Jump pads and teleporters aim well by themselves.
    if (!grounded && this.link?.kind === LINK.ride) return { forward: 0, right: 0, jump: false, fire }
    const brake = this.brake()
    if (brake) return { ...brake, fire }
    if (grounded && this.target) {
      const dance = this.dance(this.target)
      if (dance) return { ...dance, fire }
    }
    if (!this.toward || flatDistance(this.toward, this.position) < 0.15)
      return { forward: 0, right: 0, jump: false, fire }
    const heading = headingTo(this.position, this.toward)
    if (this.hurried && !this.target) return { ...this.strafeJump(this.toward), fire }
    // Released in the air, otherwise landing would jump again before looking where to go.
    return { ...this.keysToward(heading), jump: this.jump && grounded, fire }
  }

  /** Back toward the middle of the floor when the momentum leads into the void: eyes on a target do not see it. */
  private brake(): Pick<Command, 'forward' | 'right' | 'jump'> | null {
    const { time } = this.game
    const { grounded } = this.player.combatant.player
    if (!grounded || this.node === null) return null
    if (this.isRunningInto(BRAKING)) {
      this.side = -this.side
      this.brakingUntil = time + 0.15
    }
    if (time > this.brakingUntil) return null
    const { x, z } = this.navigation.inwardOf(this.node)
    const { velocity } = this.player.combatant.player
    return this.keysToward(
      headingTo(this.position, { x: x - velocity.x * BRAKING, y: 0, z: z - velocity.z * BRAKING }),
    )
  }

  /** Whether going on for some seconds leads into the void, unless that is the way. */
  private isRunningInto(seconds: number): boolean {
    const { velocity } = this.player.combatant.player
    const speed = Math.hypot(velocity.x, velocity.z)
    if (speed < 0.5) return false
    const [x, z] = [velocity.x / speed, velocity.z / speed]
    if (this.link && this.link.kind !== LINK.walk && this.toward) {
      const way = headingTo(this.position, this.toward)
      if (-Math.sin(way) * x - Math.cos(way) * z > 0.8) return false
    }
    return this.navigation.isVoid(this.position, x, z, 0.4 + speed * seconds)
  }

  /** Movement during a fight, or null to keep following the route. */
  private dance(target: ArenaPlayer): Pick<Command, 'forward' | 'right' | 'jump'> | null {
    const { time } = this.game
    const { position } = target.combatant.player
    // Someone weak, or fighting across floors, had better go on.
    // Whoever goes for a flag shoots on the way.
    if (this.goal?.isFlag) return null
    if (this.node === null || this.fighter.health < WEAK || Math.abs(position.y - this.position.y) > 2.5)
      return null
    let jump = false
    if (time > this.sideUntil) {
      this.sideUntil = time + this.skill.dodge * (0.5 + Math.random())
      this.side = Math.random() < 0.5 ? -1 : 1
      jump = Math.random() < this.skill.jumpiness
    }
    const [closest, farthest] = BOT_WEAPONS[this.fighter.weapon].range
    const distance = flatDistance(position, this.position)
    // Not at the very limit of the weapon.
    const approach = distance > farthest * 0.8 ? 1 : distance < Math.max(3, closest * 1.3) ? -1 : 0
    const heading = headingTo(this.position, position)
    for (const side of [this.side, -this.side]) {
      // Strafing alone, or diagonally.
      const direction = heading + side * (Math.PI / 2 - (approach * Math.PI) / 4)
      const [x, z] = [-Math.sin(direction), -Math.cos(direction)]
      if (!this.navigation.canStep(this.node, x, z)) continue
      this.side = side
      const lands = this.navigation.canWalk(this.node, x, z, 6) && !this.isRunningInto(HOP)
      return { ...this.keysToward(direction), jump: jump && lands }
    }
    return null
  }

  /** Gains speed in the air by turning while strafing, like any good player. */
  private strafeJump(destination: Vec3): Pick<Command, 'forward' | 'right' | 'jump'> {
    const { groundSpeed, airAcceleration, gravity, jumpVelocity } = this.game.level.config
    const { velocity, grounded } = this.player.combatant.player
    const heading = headingTo(this.position, destination)
    const speed = Math.hypot(velocity.x, velocity.z)
    const course = Math.atan2(-velocity.x, -velocity.z)
    const drift = turn(course, heading)
    // The next jump must land before the end of the straight line.
    const hop = speed * ((2 * jumpVelocity) / gravity)
    const isLong = flatDistance(this.position, destination) > hop + 2
    if (speed < groundSpeed * 0.8 || Math.abs(drift) > 0.5 || !isLong) return this.keysToward(heading)
    // Turns back toward the destination whenever the course leaves it.
    if (Math.abs(drift) > 0.1) this.hopSide = Math.sign(drift)
    else if (grounded) this.hopSide = -this.hopSide
    const gain = airAcceleration * groundSpeed * TICK_SECONDS
    const angle = Math.acos(Math.min(1, (groundSpeed - gain) / speed))
    // Forward and one side together push 45° away from the view.
    this.yaw = course + this.hopSide * (angle - Math.PI / 4)
    this.pitch *= 0.9
    return { forward: 1, right: -this.hopSide, jump: true }
  }

  /** Keys that go as close as possible to a direction without turning the head. */
  private keysToward(heading: number): { forward: number; right: number; jump: boolean } {
    // Eight directions of 45°. In between, alternates: always taking the closest one drifts off narrow ways.
    const eighth = Math.floor(turn(this.yaw, heading) / (Math.PI / 4) + Math.random())
    const angle = eighth * (Math.PI / 4)
    return { forward: Math.round(Math.cos(angle)), right: -Math.round(Math.sin(angle)) + 0, jump: false }
  }

  // --- Aim ---

  /** Turns the head. Returns whether to fire. */
  private aim(): boolean {
    const { target } = this
    if (!target || target.revival) {
      const isGoingSomewhere = this.toward && flatDistance(this.toward, this.position) > 1
      const heading = isGoingSomewhere ? headingTo(this.position, this.toward!) : this.yaw
      if (!this.hurried) this.turnTo(heading, 0, 1)
      return false
    }
    this.updateSlip(target)
    const point = this.pointToHit(target)
    const eyes = eyesOf(this.position)
    const distance = distanceBetween(eyes, point)
    const yaw = headingTo(eyes, point) + this.slip.yaw
    const pitch = Math.atan2(point.y - eyes.y, flatDistance(eyes, point)) + this.slip.pitch
    this.turnTo(yaw, pitch, 2)
    const isNear = Math.hypot(turn(this.yaw, yaw), pitch - this.pitch) < Math.max(0.03, 0.5 / distance)
    return isNear && this.isSafeToFire(target, distance)
  }

  private turnTo(yaw: number, pitch: number, eagerness: number): void {
    const { turnSpeed, tracking } = this.skill
    const most = ((turnSpeed * Math.PI) / 180) * STEP_SECONDS
    const share = Math.min(1, tracking * eagerness * STEP_SECONDS)
    const step = (angle: number) => Math.max(-most, Math.min(most, angle * share))
    this.yaw = turn(0, this.yaw + step(turn(this.yaw, yaw)))
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + step(pitch - this.pitch)))
  }

  /** The hand is never still: the mistake wanders around zero, more so with a fast target. */
  private updateSlip(target: ArenaPlayer): void {
    const { slip, skill } = this
    if (this.game.time > slip.until) {
      const { velocity, position } = target.combatant.player
      const speed = Math.hypot(velocity.x, velocity.z)
      const difficulty =
        0.6 +
        (speed / this.game.level.config.groundSpeed) *
          0.6 *
          Math.min(1, 10 / distanceBetween(position, this.position))
      const size = ((skill.aimError * Math.PI) / 180) * difficulty
      slip.wantedYaw = gaussian() * size
      slip.wantedPitch = gaussian() * size * 0.6
      slip.until = this.game.time + 0.15 + Math.random() * 0.35
    }
    slip.yaw += (slip.wantedYaw - slip.yaw) * 0.12
    slip.pitch += (slip.wantedPitch - slip.pitch) * 0.12
  }

  /** Where the target will be, at the height that suits the weapon. */
  private pointToHit(target: ArenaPlayer): Vec3 {
    const { position, velocity, grounded } = target.combatant.player
    const { fire } = WEAPONS[this.fighter.weapon]
    if (fire.mode !== 'projectile') return vec3(position.x, position.y + 1.1, position.z)
    // Explosions at the feet cannot be dodged by strafing.
    const height = fire.splashRadius > 3 && grounded ? 0.2 : 1
    const point = vec3(position.x, position.y + height, position.z)
    if (!this.skill.leads) return point
    const seconds = distanceBetween(eyesOf(this.position), point) / fire.speed
    point.x += velocity.x * seconds
    point.z += velocity.z * seconds
    if (!grounded) {
      const fall = velocity.y * seconds - (this.game.level.config.gravity * seconds * seconds) / 2
      const from = vec3(position.x, position.y + 0.5, position.z)
      const floor = this.game.level.world.castRay(from, vec3(0, -1, 0), 20)?.distance ?? 20
      point.y = Math.max(position.y + 0.5 - floor + height, point.y + fall)
    }
    return point
  }

  /** Neither into a wall nearby, nor through a teammate who could be hurt. */
  private isSafeToFire(target: ArenaPlayer, distance: number): boolean {
    const { fire } = WEAPONS[this.fighter.weapon]
    const eyes = eyesOf(this.position)
    const direction = viewDirection(this.yaw, this.pitch)
    if (fire.mode === 'projectile') {
      const obstacle = this.game.level.world.castRay(eyes, direction, Math.min(distance, fire.splashRadius))
      if (obstacle || distance < fire.splashRadius * 0.6) return false
    } else if (distance > fire.range) return false
    if (!this.game.hurtsTeammates) return true
    return [...this.game.players.values()].every((other) => {
      if (other === this.player || other === target || other.revival || other.team !== this.player.team)
        return true
      const { position } = other.combatant.player
      const path = vec3(position.x - eyes.x, position.y + 0.9 - eyes.y, position.z - eyes.z)
      const along = path.x * direction.x + path.y * direction.y + path.z * direction.z
      if (along < 0 || along > distance) return true
      const aside = Math.hypot(
        path.x - direction.x * along,
        path.y - direction.y * along,
        path.z - direction.z * along,
      )
      return aside > 1 + radius
    })
  }
}

const eyesOf = ({ x, y, z }: Vec3): Vec3 => vec3(x, y + eyeHeight, z)
const flatDistance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z)
const distanceBetween = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
/** Yaw that looks from one place to another. */
const headingTo = (from: Vec3, to: Vec3): number => Math.atan2(from.x - to.x, from.z - to.z)
/** Shortest turn from an angle to another, from -π to π. */
const turn = (from: number, to: number): number => {
  const angle = (to - from) % (Math.PI * 2)
  return angle > Math.PI ? angle - Math.PI * 2 : angle < -Math.PI ? angle + Math.PI * 2 : angle
}
/** Random number around 0, rarely beyond 2. */
const gaussian = (): number =>
  Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())
