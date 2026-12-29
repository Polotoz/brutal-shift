import {
  createFighter,
  MATCH,
  MODES,
  NETWORK,
  vec3,
  viewDirection,
  WEAPONS,
  type Vec3,
  type WeaponId,
} from '@brutal-shift/shared'
import { describe, expect, it } from 'vitest'
import type { ArenaPlayer } from '../src/game/arenaGame.ts'
import { aim, Arena, STEP, type Input } from './helpers.ts'

/** Flat, open stretch of the UPPER DECK, away from every item. */
const [LEFT, RIGHT] = [vec3(-6, 6.02, 30), vec3(4, 6.02, 30)]
const CHEST = 1.1

function duel() {
  const arena = new Arena()
  const shooter = arena.join('shooter', LEFT)
  const victim = arena.join('victim', RIGHT)
  arena.run(0.2)
  return { arena, shooter, victim }
}

const give = ({ combatant: { fighter } }: ArenaPlayer, weapon: WeaponId) => {
  fighter.owned[weapon] = true
  fighter.ammo[weapon] = WEAPONS[weapon].ammo.max
  fighter.weapon = weapon
}
const feet = (player: ArenaPlayer): Vec3 => player.combatant.player.position
const at = (from: ArenaPlayer, to: ArenaPlayer) => aim(feet(from), { ...feet(to), y: feet(to).y + CHEST })
const does = (player: ArenaPlayer, input: Input) => new Map([[player, input]])

describe('weapons between players', () => {
  it('a shot hurts, pushes, and is reported to both', () => {
    const { arena, shooter, victim } = duel()
    give(shooter, 'lancer')
    arena.run(STEP, does(shooter, { ...at(shooter, victim), fire: true }))
    expect(victim.combatant.fighter.health).toBe(10)
    expect(victim.combatant.player.velocity.x).toBeGreaterThan(3)
    expect(arena.of('hit')).toMatchObject([{ to: 'shooter', content: { damage: 90, killed: false } }])
    expect(arena.of('hurt')).toMatchObject([{ to: 'victim' }])
    expect(arena.of('hurt')[0]!.content.x).toBeCloseTo(LEFT.x, 1)
    expect(arena.effects).toMatchObject([{ type: 'shot', weapon: 'lancer', seat: 0 }])
  })

  it('every weapon can kill', () => {
    for (const weapon of ['riveter', 'demolisher', 'lancer', 'breacher', 'arc9', 'foundry'] as const) {
      const { arena, shooter, victim } = duel()
      give(shooter, weapon)
      for (let i = 0; i < 240 && !arena.of('kill').length; i++)
        arena.run(STEP, does(shooter, { ...at(shooter, victim), fire: true }))
      expect(arena.of('kill')[0]?.content, weapon).toEqual({ killer: 'shooter', victim: 'victim', weapon })
    }
  })

  it('walls protect', () => {
    const { arena, shooter, victim } = duel()
    // Under the deck.
    arena.place(victim, vec3(4, 0.02, 30))
    arena.run(0.1)
    arena.run(1, does(shooter, { ...at(shooter, victim), fire: true }))
    expect(victim.combatant.fighter.health).toBe(100)
  })

  it('an explosion throws opponents into the air', () => {
    const { arena, shooter, victim } = duel()
    give(shooter, 'demolisher')
    arena.run(0.1, does(shooter, { ...aim(feet(shooter), vec3(3, 6, 30)), fire: true }))
    let highest = 0
    for (let i = 0; i < 60; i++) {
      arena.run(STEP)
      highest = Math.max(highest, feet(victim).y)
    }
    expect(highest).toBeGreaterThan(7)
    expect(victim.combatant.fighter.health).toBeLessThan(60)
  })

  it('a weapon never found cannot be used', () => {
    const { arena, shooter, victim } = duel()
    arena.run(0.5, does(shooter, { ...at(shooter, victim), fire: true, weapon: 'lancer' }))
    expect(shooter.combatant.fighter.weapon).toBe('riveter')
    expect(arena.effects.every(({ weapon }) => weapon === 'riveter')).toBe(true)
  })

  it('the firing rate and ammunition are those of the server', () => {
    const { arena, shooter } = duel()
    arena.run(1, does(shooter, { pitch: 1.4, fire: true }))
    expect(arena.effects.length).toBeGreaterThanOrEqual(12)
    expect(arena.effects.length).toBeLessThanOrEqual(13)
    expect(shooter.combatant.fighter.ammo.riveter).toBe(100 - arena.effects.length)
  })
})

describe('lag compensation', () => {
  /** The victim runs sideways. The shooter aims at where the screen showed it, `delay` seconds ago. */
  const shootAtThePast = (delay: number, claimed = delay) => {
    const { arena, shooter, victim } = duel()
    give(shooter, 'lancer')
    arena.place(shooter, vec3(-1, 6.02, 24.5))
    const past: Vec3[] = []
    for (let i = 0; i < 60; i++) {
      arena.run(STEP, does(victim, { forward: 1, yaw: Math.PI / 2 }))
      past.unshift({ ...feet(victim) })
    }
    const seen = past[Math.round(delay / STEP)]!
    const { yaw, pitch } = aim(feet(shooter), { ...seen, y: seen.y + CHEST })
    const seenAt = arena.game.time - claimed
    arena.run(
      STEP,
      new Map([
        [shooter, { yaw, pitch, fire: true, seenAt }],
        [victim, { forward: 1, yaw: Math.PI / 2 }],
      ]),
    )
    return arena.of('hit').length > 0
  }

  it('hits what the shooter saw', () => {
    expect(shootAtThePast(0)).toBe(true)
    expect(shootAtThePast(0.15)).toBe(true)
    expect(shootAtThePast(0.25)).toBe(true)
  })

  it('misses without compensation: the test means something', () => {
    expect(shootAtThePast(0.15, 0)).toBe(false)
  })

  it('never goes further back than allowed, whatever the client claims', () => {
    expect(NETWORK.maxRewind).toBeLessThan(0.6)
    expect(shootAtThePast(0.6)).toBe(false)
    expect(shootAtThePast(0.6, 1e9)).toBe(false)
  })

  it('does not hit someone who came back since', () => {
    const { arena, shooter, victim } = duel()
    give(shooter, 'lancer')
    victim.spawnedAt = arena.game.time
    const seenAt = arena.game.time - 0.1
    arena.run(STEP, does(shooter, { ...at(shooter, victim), fire: true, seenAt }))
    expect(arena.of('hit')).toHaveLength(0)
  })
})

describe('death and return', () => {
  it('the dead do nothing, then come back whole elsewhere', () => {
    const { arena, shooter, victim } = duel()
    give(shooter, 'lancer')
    victim.combatant.fighter.health = 1
    victim.combatant.fighter.armor = 0
    arena.run(
      STEP,
      new Map([
        [shooter, { ...at(shooter, victim), fire: true }],
        [victim, { fire: true }],
      ]),
    )
    expect(victim.revival).not.toBeNull()
    const shots = arena.effects.length
    arena.run(0.4, does(victim, { fire: true, forward: 1 }))
    expect(arena.effects).toHaveLength(shots)
    // Fire was held since death: it does not count until released.
    arena.run(0.5, does(victim, { fire: true }))
    expect(victim.revival).not.toBeNull()
    arena.run(STEP)
    arena.run(STEP, does(victim, { jump: true }))
    expect(victim.revival).toBeNull()
    expect(victim.combatant.fighter).toMatchObject({
      ...createFighter(),
      cooldown: expect.any(Number) as number,
    })
    expect(victim.spawns).toBe(2)
  })

  it('comes back without asking, except while disconnected', () => {
    const { arena, victim } = duel()
    arena.place(victim, vec3(0, -11, 4))
    arena.run(0.1)
    expect(victim.revival).not.toBeNull()
    victim.connected = false
    arena.run(MODES.ffa.respawn.automatic + 0.5)
    expect(victim.revival).not.toBeNull()
    victim.connected = true
    arena.run(MODES.ffa.respawn.automatic + 0.1)
    expect(victim.revival).toBeNull()
  })

  it('items are taken by one player and come back for all', () => {
    const { arena, shooter } = duel()
    const index = arena.game.combat.items.findIndex(({ spawn }) => spawn.item === 'armorHeavy')
    const [x, y, z] = arena.game.combat.items[index]!.spawn.position
    arena.place(shooter, vec3(x, y + 0.02, z))
    arena.run(0.1)
    expect(shooter.combatant.fighter.armor).toBe(100)
    expect(arena.of('collected')).toContainEqual({ to: 'shooter', type: 'collected', content: index })
    const { respawnIn } = arena.game.combat.items[index]!
    expect(respawnIn).toBeGreaterThan(39)
    arena.place(shooter, LEFT)
    arena.run(respawnIn + 0.1)
    expect(arena.game.combat.items[index]!.respawnIn).toBe(0)
  })
})

describe('match', () => {
  const start = (...ids: string[]) => {
    const arena = new Arena()
    const players = ids.map((id) => arena.join(id))
    arena.run(MATCH.countdown + 0.1)
    expect(arena.game.match.phase).toBe('playing')
    return { arena, players }
  }
  /** Kills by the rules of the game, from two meters away. */
  const frag = (arena: Arena, killer: ArenaPlayer, victim: ArenaPlayer) => {
    if (victim.revival) arena.run(MODES.ffa.respawn.automatic)
    arena.place(killer, LEFT)
    arena.place(victim, vec3(LEFT.x + 2, LEFT.y, LEFT.z))
    // Shots look for people where they were seen: let everyone see the new places.
    arena.run(0.1)
    give(killer, 'lancer')
    killer.combatant.fighter.cooldown = 0
    victim.combatant.fighter.health = 10
    victim.spawnedAt = -1
    arena.run(STEP, does(killer, { ...at(killer, victim), fire: true }))
    expect(victim.revival).not.toBeNull()
  }

  it('starts from zero with two players and stops when one leaves', () => {
    const arena = new Arena()
    const a = arena.join('a')
    arena.run(1)
    expect(arena.game.match.phase).toBe('waiting')
    const b = arena.join('b')
    arena.run(1)
    expect(arena.game.match.phase).toBe('countdown')
    frag(arena, a, b)
    expect(a.score.frags).toBe(0)
    give(a, 'foundry')
    arena.run(MATCH.countdown)
    expect(arena.game.match.phase).toBe('playing')
    expect(a.combatant.fighter.weapon).toBe('riveter')
    arena.game.leave('b')
    arena.run(STEP)
    expect(arena.game.match.phase).toBe('waiting')
  })

  it('counts frags, deaths and assists', () => {
    const { arena, players } = start('a', 'b', 'c')
    const [a, b, c] = players as [ArenaPlayer, ArenaPlayer, ArenaPlayer]
    b.wounds.set('c', { damage: 40, at: arena.game.time })
    frag(arena, a, b)
    expect(a.score).toMatchObject({ frags: 1, deaths: 0, assists: 0 })
    expect(b.score).toMatchObject({ frags: 0, deaths: 1, assists: 0 })
    expect(c.score).toMatchObject({ frags: 0, deaths: 0, assists: 1 })
  })

  it('the pit costs a frag, or gives it to whoever pushed', () => {
    const { arena, players } = start('a', 'b')
    const [a, b] = players as [ArenaPlayer, ArenaPlayer]
    arena.place(b, vec3(0, -11, 4))
    arena.run(0.1)
    expect(b.score).toMatchObject({ frags: -1, deaths: 1, assists: 0 })
    arena.run(MODES.ffa.respawn.automatic)
    b.wounds.set('a', { damage: 5, at: arena.game.time })
    arena.place(b, vec3(0, -11, 4))
    arena.run(0.1)
    expect(a.score.frags).toBe(1)
    expect(b.score).toMatchObject({ frags: -1, deaths: 2, assists: 0 })
    expect(arena.of('kill').at(-1)!.content).toEqual({ killer: 'a', victim: 'b', weapon: null })
  })

  it('ends at the frag limit, shows the results, then starts again', () => {
    const { arena, players } = start('a', 'b')
    const [a, b] = players as [ArenaPlayer, ArenaPlayer]
    a.score.frags = MODES.ffa.scoreLimit! - 1
    frag(arena, a, b)
    expect(arena.game.match).toMatchObject({ phase: 'finished', winner: 'a' })
    const shots = arena.effects.length
    arena.run(1, does(a, { fire: true }))
    expect(arena.effects).toHaveLength(shots)
    arena.run(MATCH.results + MATCH.countdown)
    expect(arena.game.match).toMatchObject({ phase: 'playing', winner: '' })
    expect(a.score.frags).toBe(0)
  })

  it('goes on after the end when tied, until the next frag', () => {
    const { arena, players } = start('a', 'b')
    const [a, b] = players as [ArenaPlayer, ArenaPlayer]
    arena.game.match.endsAt = arena.game.step + 5
    arena.run(1)
    expect(arena.game.match.phase).toBe('overtime')
    frag(arena, b, a)
    expect(arena.game.match).toMatchObject({ phase: 'finished', winner: 'b' })
  })

  it('ends on time when someone leads', () => {
    const { arena, players } = start('a', 'b')
    players[1]!.score.frags = 3
    arena.game.match.endsAt = arena.game.step + 5
    arena.run(1)
    expect(arena.game.match).toMatchObject({ phase: 'finished', winner: 'b' })
  })

  it('nobody shoots from where nobody is', () => {
    // Directions are those of the simulation: guards the helper used by these tests.
    const { yaw, pitch } = aim(vec3(), vec3(3, 1.62, -4))
    expect(viewDirection(yaw, pitch).x).toBeCloseTo(0.6)
    expect(viewDirection(yaw, pitch).z).toBeCloseTo(-0.8)
  })
})
