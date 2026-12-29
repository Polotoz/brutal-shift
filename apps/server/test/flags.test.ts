import {
  DEFAULT_MOVEMENT,
  defaultRules,
  FLAGS,
  Level,
  MAPS,
  MATCH,
  MODES,
  vec3,
  type RoomMessages,
} from '@brutal-shift/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { ArenaGame, type ArenaPlayer } from '../src/game/arenaGame.ts'
import { STEP } from './helpers.ts'

const level = new Level(MAPS['terminal-47'], { ...DEFAULT_MOVEMENT })
const [HOME, AWAY] = MAPS['terminal-47'].flags!.map((position) => vec3(...position))
/** In the middle of the hall, on the ground. */
const MIDDLE = vec3(-12, 0.02, 0)

describe('capture the flag', () => {
  let game: ArenaGame
  /** In the teams 0, 1, 0, 1. */
  let players: ArenaPlayer[]
  let events: RoomMessages['flag'][]

  const run = (seconds = STEP) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++)
      for (const { type, content } of game.advance().messages) if (type === 'flag') events.push(content)
  }
  const place = (player: ArenaPlayer, position = MIDDLE) => {
    Object.assign(player.combatant.player, { position: { ...position }, velocity: vec3() })
    run()
  }
  const die = (player: ArenaPlayer) => {
    player.combatant.player.position = vec3(0, -500, 0)
    run()
  }

  beforeEach(() => {
    events = []
    game = new ArenaGame(level, defaultRules('ctf', 'terminal-47'))
    players = ['a', 'b', 'c', 'd'].map((id) => game.join(id))
    run(MATCH.countdown + 0.1)
    expect(game.match.phase).toBe('playing')
  })

  it('counts a flag brought home, not frags', () => {
    const [runner, victim] = players as [ArenaPlayer, ArenaPlayer]
    place(runner, AWAY)
    expect(events).toEqual([{ event: 'taken', team: 1, by: 'a' }])
    place(runner)
    expect(game.flags!.all[1].position).toMatchObject({ x: MIDDLE.x, z: MIDDLE.z })
    victim.wounds.set('a', { damage: 90, at: game.time })
    die(victim)
    expect(runner.score.frags).toBe(1)
    expect(game.teamScores).toEqual([0, 0])
    place(runner, HOME)
    expect(events.at(-1)).toEqual({ event: 'captured', team: 1, by: 'a' })
    expect(game.teamScores).toEqual([1, 0])
    expect(runner.score.captures).toBe(1)
    expect(game.flags!.all[1].isHome).toBe(true)
  })

  it('refuses a capture as long as the own flag is away', () => {
    const [runner, thief] = players as [ArenaPlayer, ArenaPlayer]
    place(thief, HOME)
    place(thief)
    place(runner, AWAY)
    place(runner, HOME)
    run(0.5)
    expect(game.teamScores).toEqual([0, 0])
    // Leaving the game drops the flag, which its team then only has to touch.
    game.leave('b')
    run()
    expect(events.at(-1)).toEqual({ event: 'dropped', team: 0, by: 'b' })
    place(players[2]!)
    expect(events.at(-1)).toEqual({ event: 'returned', team: 0, by: 'c' })
    place(runner, HOME)
    expect(game.teamScores).toEqual([1, 0])
  })

  it('drops the flag on the floor below the dead, where anyone may take it again', () => {
    const [runner, , mate] = players as [ArenaPlayer, ArenaPlayer, ArenaPlayer]
    place(runner, AWAY)
    place(runner, vec3(MIDDLE.x, 6, MIDDLE.z))
    die(runner)
    expect(events.at(-1)).toEqual({ event: 'dropped', team: 1, by: 'a' })
    const { position, isHome } = game.flags!.all[1]
    expect(isHome).toBe(false)
    expect(position.y).toBeCloseTo(0, 2)
    place(mate)
    expect(events.at(-1)).toEqual({ event: 'taken', team: 1, by: 'c' })
  })

  it('brings a forgotten flag back after a while', () => {
    const [runner] = players as [ArenaPlayer]
    place(runner, AWAY)
    place(runner)
    die(runner)
    run(FLAGS.returnSeconds - 1)
    expect(game.flags!.all[1].isHome).toBe(false)
    run(1.5)
    expect(events.at(-1)).toEqual({ event: 'returned', team: 1, by: null })
  })

  it('ends at the limit, and starts again with both flags home', () => {
    const [runner, thief] = players as [ArenaPlayer, ArenaPlayer]
    place(thief, HOME)
    game.teamScores[1] = MODES.ctf.scoreLimit!
    run()
    expect(game.match).toMatchObject({ phase: 'finished', winner: '1' })
    place(runner, AWAY)
    expect(events).toHaveLength(1)
    run(MATCH.results + MATCH.countdown + 0.1)
    expect(game.match.phase).toBe('playing')
    expect(game.teamScores).toEqual([0, 0])
    expect(game.flags!.all.every(({ isHome }) => isHome)).toBe(true)
  })

  it('brings everyone back on their side', () => {
    for (const { team, combatant } of players)
      expect(Math.sign(combatant.player.position.x)).toBe(team === 0 ? -1 : 1)
  })
})
