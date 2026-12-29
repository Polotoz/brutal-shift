import { readFileSync } from 'node:fs'
import {
  BOT_SKILLS,
  createPlayerState,
  DEFAULT_MOVEMENT,
  defaultRules,
  initPhysics,
  Level,
  MAP_IDS,
  MAPS,
  MATCH,
  MODES,
  TICK_SECONDS,
  vec3,
  WEAPON_IDS,
  type MapId,
  type RoomRules,
} from '@brutal-shift/shared'
import { describe, expect, it } from 'vitest'
import {
  LINK,
  Navigation,
  navigationFingerprint,
  navigationUrl,
  type NavigationFile,
} from '../src/bots/navigation.ts'
import { Bot } from '../src/bots/bot.ts'
import { BotSquad } from '../src/bots/squad.ts'
import { ArenaGame, type ArenaPlayer, type OutgoingMessage } from '../src/game/arenaGame.ts'
import { STEP } from './helpers.ts'

await initPhysics()
const arenas = Object.fromEntries(
  MAP_IDS.map((id) => {
    const level = new Level(MAPS[id], { ...DEFAULT_MOVEMENT })
    return [id, { level, navigation: Navigation.load(id, level.world) }]
  }),
) as Record<MapId, { level: Level; navigation: Navigation }>

function open(map: MapId, changes: Partial<RoomRules>) {
  const { level, navigation } = arenas[map]
  const rules = { ...defaultRules('ffa', map), ...changes }
  const game = new ArenaGame(level, rules)
  const squad = new BotSquad(game, navigation, rules)
  const messages: OutgoingMessage[] = []
  squad.fill()
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      squad.play()
      messages.push(...game.advance().messages)
    }
  }
  const kills = () => messages.flatMap((message) => (message.type === 'kill' ? [message.content] : []))
  return { game, squad, messages, run, kills }
}

describe.each(MAP_IDS)('navigation of %s', (id) => {
  const { navigation, level } = arenas[id]

  it('is up to date (run `pnpm bake` otherwise)', () => {
    const file = JSON.parse(readFileSync(navigationUrl(id), 'utf8')) as NavigationFile
    expect(file.fingerprint).toBe(navigationFingerprint(MAPS[id]))
  })

  it('leads to every item and spawn point, from every one of them', () => {
    const places = [...level.map.items, ...level.map.spawns].map(({ position }) => {
      const node = navigation.nodeAt(vec3(...position))
      expect(node, position.join()).not.toBeNull()
      return node!
    })
    for (const goal of places) {
      const { seconds } = navigation.routeTo(goal)
      for (const start of places) expect(seconds[start], `${start} to ${goal}`).toBeLessThan(20)
    }
  })

  it('only calls straight what can be walked by heading for the end', () => {
    const { nodes } = navigation
    let count = 0
    for (let from = 0; from < nodes.length; from += 97) {
      const start = nodes[from]!.position
      const { seconds } = navigation.routeTo(from)
      for (let to = from % 13; to < nodes.length; to += 13) {
        const end = nodes[to]!.position
        const distance = Math.hypot(end.x - start.x, end.z - start.z)
        if (distance < 4 || distance > 14 || seconds[to]! > 4 || !navigation.isStraight(from, to)) continue
        count++
        const state = createPlayerState({ ...start })
        for (let i = 0; i < (distance / DEFAULT_MOVEMENT.groundSpeed + 0.4) / TICK_SECONDS; i++) {
          const left = Math.hypot(end.x - state.position.x, end.z - state.position.z)
          if (left < 0.5) break
          const yaw = Math.atan2(state.position.x - end.x, state.position.z - end.z)
          const { died } = level.tick(state, { forward: 1, right: 0, jump: false, yaw }, TICK_SECONDS)
          expect(died).toBe(false)
        }
        expect(Math.abs(state.position.y - end.y), `${from} to ${to}`).toBeLessThan(1.5)
      }
    }
    expect(count).toBeGreaterThan(20)
  })

  it('knows the jump pads and teleporters', () => {
    const rides = navigation.nodes.flatMap(({ links }) => links.filter(({ kind }) => kind === LINK.ride))
    const near = ({ toward }: (typeof rides)[number], x: number, z: number) =>
      Math.hypot(toward.x - x, toward.z - z) < 2.5
    for (const { id: name, position } of level.map.jumpPads)
      expect(
        rides.some((ride) => near(ride, position[0], position[2])),
        name,
      ).toBe(true)
    for (const { id: name, trigger } of level.map.teleporters) {
      const [x, z] = [(trigger.min[0] + trigger.max[0]) / 2, (trigger.min[2] + trigger.max[2]) / 2]
      expect(
        rides.some((ride) => near(ride, x, z)),
        name,
      ).toBe(true)
    }
  })
})

describe('bots', () => {
  it.each(MODES.ctf.maps)('steal flags and bring them home in %s', (map) => {
    const { game, messages, run } = open(map, { mode: 'ctf', bots: 8 })
    run(MATCH.countdown + 150)
    const events = messages.flatMap(({ type, content }) => (type === 'flag' ? [content.event] : []))
    expect(events.filter((event) => event === 'taken').length).toBeGreaterThan(2)
    expect(events).toContain('captured')
    expect([...game.players.values()].some(({ score }) => score.captures > 0)).toBe(true)
  })

  it.each(MAP_IDS)('move, collect, and kill each other in %s', (map) => {
    const { game, messages, run, kills } = open(map, { bots: 6 })
    // Bots play by chance: far more than the few kills expected below.
    run(MATCH.countdown + 90)
    expect(kills().filter(({ killer, victim }) => killer !== victim).length).toBeGreaterThan(5)
    expect(messages.filter(({ type }) => type === 'collected').length).toBeGreaterThan(10)
    for (const { statistics } of game.players.values())
      expect(WEAPON_IDS.some((id) => statistics.weapons[id].fired > 0)).toBe(true)
  })

  it('never stay in the same place', () => {
    const { game, run } = open('drydock-31', { bots: 4 })
    const places = new Map([...game.players.keys()].map((id) => [id, new Set<string>()]))
    for (let i = 0; i < 40; i++) {
      run(1)
      for (const [id, { combatant }] of game.players) {
        const { x, z } = combatant.player.position
        places.get(id)!.add(`${Math.round(x / 6)},${Math.round(z / 6)}`)
      }
    }
    for (const [id, visited] of places) expect(visited.size, id).toBeGreaterThan(10)
  })

  it('fight above the void without walking off the edge', () => {
    const { run, kills } = open('exhaust-88', { bots: 6 })
    run(MATCH.countdown + 120)
    const falls = kills().filter(({ weapon }) => weapon === null)
    // Some are pushed. Before they learned to brake, there were as many falls as frags.
    expect(falls.length).toBeLessThan((kills().length - falls.length) / 2)
  })

  it('shoot the other team only', () => {
    const { game, run, kills } = open('drydock-31', { mode: 'tdm', bots: 6 })
    run(MATCH.countdown + 90)
    const teamOf = (id: string) => game.players.get(id)!.team
    const frags = kills().filter(({ killer, victim }) => killer !== victim)
    expect(frags.length).toBeGreaterThan(3)
    for (const { killer, victim } of frags) expect(teamOf(killer)).not.toBe(teamOf(victim))
  })

  it('play instagib', () => {
    const { run, kills } = open('silo-12', { mode: 'instagib', bots: 4 })
    run(MATCH.countdown + 60)
    expect(kills().length).toBeGreaterThan(5)
  })

  it.each(['gungame', 'rockets'] as const)('play %s', (mode) => {
    const { game, run, kills } = open('sector-09', { mode, bots: 6 })
    run(MATCH.countdown + 60)
    expect(kills().filter(({ killer, victim }) => killer !== victim).length).toBeGreaterThan(5)
    if (mode === 'gungame') expect([...game.players.values()].some(({ score }) => score.frags > 1)).toBe(true)
  })

  it.each(MAP_IDS)('cope with mutators in %s', (map) => {
    const { run, kills } = open(map, { bots: 6, mutators: ['moonGravity', 'doubleSpeed'] })
    run(MATCH.countdown + 60)
    const falls = kills().filter(({ weapon }) => weapon === null)
    expect(kills().length - falls.length).toBeGreaterThan(5)
  })

  it('win more often when they are more skilled', () => {
    const { level, navigation } = arenas['silo-12']
    const game = new ArenaGame(level, defaultRules('ffa', 'silo-12'))
    const bots = (['hard', 'easy'] as const).map(
      (skill) => new Bot(game, game.join(skill, true), navigation, BOT_SKILLS[skill]),
    )
    for (let i = 0; i < 120 / STEP; i++) {
      for (const bot of bots) bot.play()
      game.advance()
    }
    const [strong, weak] = bots.map(({ player }) => player) as [ArenaPlayer, ArenaPlayer]
    expect(strong.score.frags).toBeGreaterThan(weak.score.frags)
  })
})

describe('seats', () => {
  it('are given back to people, then taken again', () => {
    const { game, squad } = open('sector-09', { maxPlayers: 4, bots: 3 })
    expect(squad.bots.size).toBe(3)
    for (const [i, id] of ['a', 'b', 'c', 'd'].entries()) {
      squad.fill(1)
      const player = game.join(id)
      expect(game.players.size).toBe(4)
      expect(player.seat).toBeLessThan(4)
      expect(squad.bots.size).toBe(3 - i)
    }
    game.leave('a')
    squad.fill()
    expect(squad.bots.size).toBe(1)
    expect(game.players.size).toBe(4)
  })

  it('go first in the largest team', () => {
    const { game, squad } = open('drydock-31', { mode: 'tdm', maxPlayers: 6, bots: 5 })
    for (const id of ['a', 'b', 'c']) {
      squad.fill(1)
      game.join(id)
      const sizes = [0, 1].map((team) => [...game.players.values()].filter((p) => p.team === team).length)
      expect(sizes).toEqual([3, 3])
    }
  })
})

describe('the report of a match', () => {
  it('is sent once to people, and to nobody else', () => {
    const { game, messages, run } = open('silo-12', { bots: 3 })
    const player = game.join('me')
    run(MATCH.countdown + 5)
    expect(game.match.phase).toBe('playing')
    player.score.frags = 29
    Object.assign(player.statistics.weapons.lancer, { fired: 4, hits: 2, damage: 180, destroyed: 2 })
    player.score.frags = 30
    run(1)
    const reports = messages.filter(({ type }) => type === 'report')
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({
      to: 'me',
      content: { mode: 'ffa', map: 'silo-12', won: true, rank: 1, players: 4, bots: 3 },
    })
    const [report] = reports as Extract<OutgoingMessage, { type: 'report' }>[]
    expect(report!.content.seconds).toBeGreaterThan(4)
    expect(report!.content.weapons.lancer).toEqual({ fired: 4, hits: 2, damage: 180, destroyed: 2 })
    run(MATCH.results + MATCH.countdown + 1)
    expect(game.match.phase).toBe('playing')
    expect(player.statistics.weapons.lancer.fired).toBe(0)
  })
})
