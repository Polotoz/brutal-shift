import {
  defaultRules,
  length,
  MAPS,
  subtract,
  vec3,
  type RoomRules,
  type SpawnPoint,
} from '@brutal-shift/shared'
import { describe, expect, it } from 'vitest'
import { ArenaGame, type ArenaPlayer } from '../src/game/arenaGame.ts'
import { CommandQueue } from '../src/game/commandQueue.ts'
import { Arena, command, level, link, randomDelay, RemoteClient, STEP, type Input } from './helpers.ts'

const SPAWN = MAPS['sector-09'].spawns[0]!

/** Runs around the hall while jumping, turning and firing. */
const DANCE = (i: number): Input => ({
  forward: 1,
  right: Math.floor(i / 90) % 2 ? 1 : -1,
  jump: i % 240 > 60,
  fire: i % 300 > 150,
  yaw: Math.sin(i / 100) * 2,
})

const placeAt = (player: ArenaPlayer, point: SpawnPoint) => {
  player.combatant.player = level.spawn(point)
}

interface Scene {
  delay: () => number
  input?: (i: number) => Input
  steps?: number
  prepare?: (player: ArenaPlayer) => void
  onStep?: (step: number, player: ArenaPlayer) => void
  rules?: Partial<RoomRules>
}

function play({ delay, input = DANCE, steps = 800, prepare, onStep, rules }: Scene) {
  const game = new ArenaGame(level, { ...defaultRules(rules?.mode ?? 'ffa', 'sector-09'), ...rules })
  const player = game.join('a')
  placeAt(player, SPAWN)
  prepare?.(player)
  const client = new RemoteClient(game, player, delay)
  let largestJump = 0
  for (let step = 0; step < steps; step++) {
    const before = client.shown
    const now = step * STEP
    client.play(now, input)
    largestJump = Math.max(largestJump, length(subtract(client.shown, before)))
    const { effects } = game.advance()
    onStep?.(step, player)
    client.listen(now, effects)
  }
  return { client, player, largestJump }
}

describe('prediction and reconciliation', () => {
  it('never needs a correction on a good connection, even while shooting', () => {
    const { client, player } = play({ delay: () => 0.02 })
    expect(client.prediction.corrections).toBe(0)
    expect(player.spawns).toBe(1)
    expect(client.prediction.self.fighter.ammo.riveter).toBeLessThan(80)
  })

  it('is as exact with every mutator, which change what happens', () => {
    const usual = play({ delay: () => 0.05 })
    const { client, player } = play({
      delay: () => 0.05,
      rules: { mutators: ['moonGravity', 'doubleSpeed', 'endlessAmmo'] },
    })
    expect(client.prediction.corrections).toBe(0)
    expect(player.combatant.fighter.ammo.riveter).toBeGreaterThan(usual.player.combatant.fighter.ammo.riveter)
    expect(subtract(client.shown, usual.client.shown)).not.toEqual(vec3())
  })

  it('stays right with 200 ms of latency and 60 ms of jitter', () => {
    const { client } = play({ delay: randomDelay(0.1, 0.06) })
    expect(client.prediction.corrections).toBe(0)
    expect(client.prediction.pending).toBeGreaterThan(20)
    expect(client.prediction.pending).toBeLessThan(60)
  })

  it('absorbs a lost packet without any correction', () => {
    let sent = 0
    const { client } = play({ delay: () => (++sent % 100 === 0 ? 0.25 : 0.08) })
    expect(client.prediction.corrections).toBe(0)
  })

  it('predicts a blast jump exactly', () => {
    const { client, player } = play({
      delay: () => 0.1,
      steps: 130,
      prepare: ({ combatant: { fighter } }) => {
        fighter.owned.demolisher = true
        fighter.ammo.demolisher = 5
        fighter.weapon = 'demolisher'
      },
      input: (i) => ({ pitch: -1.5, jump: i > 60, fire: i > 60 && i < 70 }),
    })
    expect(client.events.filter(({ type }) => type === 'explosion')).toHaveLength(1)
    // The server sends the same explosion, under the same number.
    const shown = client.events.find((event) => event.type === 'explosion')
    expect(client.effects.find(({ type }) => type === 'explosion')?.id).toBe(shown?.id)
    expect(player.combatant.fighter.health).toBeLessThan(100)
    expect(client.prediction.self.fighter.health).toBe(player.combatant.fighter.health)
    expect(client.prediction.corrections).toBe(0)
  })

  it('takes a push it could not foresee without showing a jump', () => {
    const { client, largestJump } = play({
      delay: () => 0.05,
      // Far from any hole: a new life would be a real jump.
      steps: 140,
      onStep: (step, { combatant }) => {
        if (step === 60) combatant.player.velocity.x += 3
      },
    })
    expect(client.prediction.corrections).toBeGreaterThan(0)
    expect(client.prediction.corrections).toBeLessThan(4)
    // Never more than what running fast covers in one step.
    expect(largestJump).toBeLessThan(0.4)
  })

  it('takes ammunition and health from the server', () => {
    const { client } = play({
      delay: () => 0.05,
      steps: 140,
      onStep: (step, { combatant: { fighter } }) => {
        if (step !== 60) return
        fighter.health = 40
        fighter.owned.lancer = true
        fighter.ammo.lancer = 8
      },
    })
    const { fighter } = client.prediction.self
    expect(fighter).toMatchObject({ health: 40, ammo: { lancer: 8 }, owned: { lancer: true } })
    expect(client.prediction.corrections).toBe(0)
  })

  it('agrees again with the server after a long interruption', () => {
    let elapsed = 0
    const { client, player } = play({
      // Everything sent during half a second arrives together.
      delay: () => (elapsed > 5 && elapsed < 5.5 ? Math.max(0.05, 5.5 - elapsed) : 0.05),
      onStep: (step) => (elapsed = step * STEP),
      input: (i) => (i < 1300 ? DANCE(i) : {}),
    })
    const { position } = client.prediction.self.player
    expect(length(subtract(position, player.combatant.player.position))).toBeLessThan(0.01)
    // The delay caused by the interruption must not last.
    expect(client.prediction.pending).toBeLessThan(30)
  })

  it('messages keep their order', () => {
    const { send, receive } = link<number>(randomDelay(0, 1))
    for (let i = 0; i < 50; i++) send(i / 100, i)
    expect(receive(10)).toEqual(Array.from({ length: 50 }, (_, i) => i))
  })
})

describe('time given to commands', () => {
  /** Ticks run during `steps` server steps for someone sending `perStep` commands at each one. */
  const ticksRun = (perStep: number, steps: number) => {
    const queue = new CommandQueue()
    let [sequence, ticks] = [0, 0]
    for (let step = 0; step < steps; step++) {
      queue.receive(Array.from({ length: perStep }, () => command(++sequence)))
      ticks += queue.next().commands.length
    }
    return ticks
  }

  it('sending commands faster gains 300 ms once, then nothing', () => {
    const [minute, tenMinutes] = [3600, 36_000]
    expect(ticksRun(2, minute)).toBe(2 * minute)
    expect(ticksRun(10, minute)).toBeLessThan(2 * minute * 1.01 + 40)
    expect(ticksRun(10, tenMinutes)).toBeLessThan(2 * tenMinutes * 1.01 + 40)
  })

  it('commands already run or out of order are ignored', () => {
    const queue = new CommandQueue()
    queue.receive([command(1), command(2)])
    expect(queue.next().commands).toHaveLength(2)
    queue.receive([command(1), command(2)])
    expect(queue.next().commands).toHaveLength(0)
    queue.receive([command(5)])
    queue.receive([command(4)])
    expect(queue.next().commands).toHaveLength(1)
    expect(queue.acknowledged).toBe(5)
  })

  it('someone who stops answering in the air still falls', () => {
    const arena = new Arena()
    const player = arena.join('a', vec3(0, 7, 30))
    player.queue.receive([command(1, { forward: 1 })])
    for (let step = 0; step < 150; step++) arena.game.advance()
    expect(player.combatant.player.grounded).toBe(true)
    expect(length(player.combatant.player.velocity)).toBeLessThan(0.01)
  })
})
