import { BOT_NAMES, BOT_SKILLS, type RoomRules } from '@brutal-shift/shared'
import type { ArenaGame } from '../game/arenaGame.ts'
import { Bot } from './bot.ts'
import type { Navigation } from './navigation.ts'

/** The bots of a room. They fill the seats people leave free, and give them back. */
export class BotSquad {
  readonly bots = new Map<string, Bot>()
  private readonly game: ArenaGame
  private readonly navigation: Navigation
  private readonly rules: RoomRules

  constructor(game: ArenaGame, navigation: Navigation, rules: RoomRules) {
    this.game = game
    this.navigation = navigation
    this.rules = rules
  }

  /** Adds or removes bots. Call it before `arriving` people join, and after someone leaves. */
  fill(arriving = 0): void {
    const { players } = this.game
    const people = players.size - this.bots.size + arriving
    const wanted = Math.min(this.rules.bots, this.rules.maxPlayers - people)
    while (this.bots.size > wanted) this.remove()
    while (this.bots.size < wanted) this.add()
  }

  /** Call it before each step of the game. */
  play(): void {
    for (const bot of this.bots.values()) bot.play()
  }

  private add(): void {
    const name = BOT_NAMES.find((candidate) => !this.bots.has(candidate))!
    const player = this.game.join(name, true)
    this.bots.set(name, new Bot(this.game, player, this.navigation, BOT_SKILLS[this.rules.botSkill]))
  }

  /** The least useful one of the largest team. */
  private remove(): void {
    const all = [...this.game.players.values()]
    const sizeOf = (team: number) => all.filter((player) => player.team === team).length
    const [id] = [...this.bots].sort(
      ([, { player: a }], [, { player: b }]) =>
        sizeOf(b.team) - sizeOf(a.team) || a.score.frags - b.score.frags,
    )[0]!
    this.bots.delete(id)
    this.game.leave(id)
  }
}
