import { MATCH, MODES, vec3, WEAPON_IDS, type ModeId, type RoomRules } from '@brutal-shift/shared'
import { describe, expect, it } from 'vitest'
import type { ArenaPlayer } from '../src/game/arenaGame.ts'
import { aim, Arena, STEP } from './helpers.ts'

/** Two places of the upper deck that see each other. */
const LEFT = vec3(-3, 6.02, 28)
const RIGHT = vec3(3, 6.02, 28)

function start(count: number, rules: Partial<RoomRules> & { mode: ModeId }) {
  const arena = new Arena(rules)
  const players = Array.from({ length: count }, (_, i) => arena.join(`p${i}`))
  arena.run(MATCH.countdown + 0.1)
  expect(arena.game.match.phase).toBe('playing')
  return { arena, players }
}

/** One shot of the LANCER at someone about to die. Returns whether it killed. */
function shoot(arena: Arena, killer: ArenaPlayer, victim: ArenaPlayer, health = 10): boolean {
  if (killer.revival || victim.revival) arena.run(MODES.ffa.respawn.automatic + 0.1)
  arena.place(killer, LEFT)
  arena.place(victim, RIGHT)
  // Shots look for people where they were seen.
  arena.run(0.1)
  const { fighter } = killer.combatant
  Object.assign(fighter, { weapon: 'lancer', nextWeapon: null, cooldown: 0 })
  fighter.owned.lancer = true
  fighter.ammo.lancer = 5
  victim.combatant.fighter.health = health
  victim.spawnedAt = -1
  arena.run(STEP, new Map([[killer, { ...aim(LEFT, RIGHT), fire: true }]]))
  return victim.revival !== null
}

const teams = (players: readonly ArenaPlayer[]) => players.map(({ team }) => team)

describe('team deathmatch', () => {
  it('fills the smallest team, and adds frags up', () => {
    const { arena, players } = start(4, { mode: 'tdm' })
    expect(teams(players)).toEqual([0, 1, 0, 1])
    expect(shoot(arena, players[0]!, players[1]!)).toBe(true)
    expect(shoot(arena, players[2]!, players[3]!)).toBe(true)
    expect(arena.game.teamScores).toEqual([2, 0])
  })

  it('needs someone in both teams', () => {
    const { arena, players } = start(2, { mode: 'tdm' })
    arena.game.leave(players[1]!.combatant.id)
    arena.run(STEP)
    expect(arena.game.match.phase).toBe('waiting')
  })

  it('lets shots through teammates', () => {
    const { arena, players } = start(4, { mode: 'tdm' })
    expect(shoot(arena, players[0]!, players[2]!)).toBe(false)
    expect(players[2]!.combatant.fighter.health).toBe(10)
  })

  it('with friendly fire, killing a teammate costs a frag and helps nobody', () => {
    const { arena, players } = start(4, { mode: 'tdm', friendlyFire: true })
    const [killer, , mate] = players as [ArenaPlayer, ArenaPlayer, ArenaPlayer]
    expect(shoot(arena, killer, mate)).toBe(true)
    expect(killer.score.frags).toBe(-1)
    expect(arena.game.teamScores).toEqual([-1, 0])
    arena.run(MODES.tdm.respawn.automatic + 0.1)
    shoot(arena, killer, mate, 100)
    expect(mate.wounds.size).toBe(0)
  })

  it('is won by a team at the frag limit, then starts from zero', () => {
    const { arena, players } = start(4, { mode: 'tdm' })
    arena.game.teamScores[1] = MODES.tdm.scoreLimit! - 1
    shoot(arena, players[1]!, players[0]!)
    expect(arena.game.match).toMatchObject({ phase: 'finished', winner: '1' })
    arena.run(MATCH.results + MATCH.countdown + 0.1)
    expect(arena.game.match.phase).toBe('playing')
    expect(arena.game.teamScores).toEqual([0, 0])
  })

  it('goes on when both teams are tied at the end', () => {
    const { arena, players } = start(4, { mode: 'tdm' })
    // The best player does not matter.
    players[0]!.score.frags = 5
    arena.game.match.endsAt = arena.game.step + 5
    arena.run(0.2)
    expect(arena.game.match.phase).toBe('overtime')
    shoot(arena, players[1]!, players[0]!)
    expect(arena.game.match).toMatchObject({ phase: 'finished', winner: '1' })
  })

  it('evens the teams between two matches, not during one', () => {
    const { arena, players } = start(6, { mode: 'tdm' })
    arena.game.leave('p1')
    arena.game.leave('p3')
    arena.run(1)
    expect(teams(players.filter((_, i) => i !== 1 && i !== 3))).toEqual([0, 0, 0, 1])
    arena.game.teamScores[0] = MODES.tdm.scoreLimit!
    arena.run(STEP)
    expect(arena.game.match.phase).toBe('finished')
    arena.run(MATCH.results + MATCH.countdown + 0.1)
    expect(teams([...arena.game.players.values()])).toEqual([0, 0, 1, 1])
  })
})

describe('duel', () => {
  it('only ends with time', () => {
    const { arena, players } = start(2, { mode: 'duel' })
    players[0]!.score.frags = 200
    arena.run(1)
    expect(arena.game.match.phase).toBe('playing')
    arena.game.match.endsAt = arena.game.step + 5
    arena.run(0.2)
    expect(arena.game.match).toMatchObject({ phase: 'finished', winner: 'p0' })
  })
})

describe('instagib', () => {
  it('kills with one hit, whatever the health, and brings back quickly', () => {
    const { arena, players } = start(2, { mode: 'instagib' })
    const [killer, victim] = players as [ArenaPlayer, ArenaPlayer]
    expect(arena.game.combat.items).toEqual([])
    expect(killer.combatant.fighter.weapon).toBe('lancer')
    victim.combatant.fighter.armor = 100
    expect(shoot(arena, killer, victim, 200)).toBe(true)
    expect(killer.score.frags).toBe(1)
    arena.run(MODES.instagib.respawn.automatic + 0.1)
    expect(victim.revival).toBeNull()
    expect(victim.combatant.fighter.weapon).toBe('lancer')
  })
})

describe('gun game', () => {
  const owned = ({ combatant: { fighter } }: ArenaPlayer) => WEAPON_IDS.filter((id) => fighter.owned[id])

  it('gives the next weapon with each frag, for good', () => {
    const { arena, players } = start(2, { mode: 'gungame' })
    const [killer, victim] = players as [ArenaPlayer, ArenaPlayer]
    expect(owned(killer)).toEqual(['riveter'])
    expect(arena.game.combat.items.map(({ spawn }) => spawn.item)).not.toContain('demolisher')
    shoot(arena, killer, victim)
    expect(killer.combatant.fighter.weapon).toBe('breacher')
    expect(owned(killer)).toEqual(['breacher'])
    // Coming back does not lose it.
    shoot(arena, victim, killer)
    arena.run(MODES.gungame.respawn.automatic + 0.1)
    expect(owned(killer)).toEqual(['breacher'])
    expect(killer.combatant.fighter.weapon).toBe('breacher')
  })

  it('goes back one weapon after an accident, and to the first one in the next match', () => {
    const { arena, players } = start(2, { mode: 'gungame' })
    const [clumsy] = players as [ArenaPlayer]
    clumsy.score.frags = 3
    arena.place(clumsy, vec3(0, -500, 0))
    arena.run(MODES.gungame.respawn.automatic + 0.1)
    expect(clumsy.score.frags).toBe(2)
    expect(owned(clumsy)).toEqual(['arc9'])
    clumsy.score.frags = MODES.gungame.scoreLimit!
    arena.run(MATCH.results + MATCH.countdown + 0.1)
    expect(owned(clumsy)).toEqual(['riveter'])
  })
})

describe('rocket arena', () => {
  it('only has the DEMOLISHER, whose blasts push without hurting their owner', () => {
    const { arena, players } = start(2, { mode: 'rockets' })
    const [jumper] = players as [ArenaPlayer]
    const { fighter } = jumper.combatant
    expect(arena.game.combat.items).toEqual([])
    expect(fighter).toMatchObject({ weapon: 'demolisher', health: 100, armor: 100 })
    arena.place(jumper, LEFT)
    arena.run(0.1)
    arena.run(0.2, new Map([[jumper, { pitch: -1.5, fire: true }]]))
    expect(jumper.combatant.player.velocity.y).toBeGreaterThan(5)
    expect(fighter).toMatchObject({ health: 100, armor: 100 })
  })
})

it('mutators only change their own room', () => {
  const { arena } = start(2, { mode: 'ffa', mutators: ['moonGravity'] })
  const usual = new Arena()
  expect(arena.game.level.config.gravity).toBeLessThan(usual.game.level.config.gravity)
  expect(arena.game.level.world).toBe(usual.game.level.world)
})

it('the room may ask for a longer wait before coming back', () => {
  const { arena, players } = start(2, { mode: 'ffa', respawnDelay: 3 })
  const [killer, victim] = players as [ArenaPlayer, ArenaPlayer]
  shoot(arena, killer, victim)
  // Alternates, since holding the button is not asking.
  for (let i = 0; i < 20; i++) arena.run(0.1, new Map([[victim, { fire: i % 2 === 0 }]]))
  expect(victim.revival).not.toBeNull()
  arena.run(1.2)
  expect(victim.revival).toBeNull()
})
