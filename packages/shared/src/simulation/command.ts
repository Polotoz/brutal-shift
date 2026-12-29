import type { Combat, Combatant, CombatEvent } from '../combat/combat.ts'
import { TICK_SECONDS } from '../configuration/simulation.ts'
import type { Command } from '../network/protocol.ts'
import type { Level, TickEvents } from './level.ts'

export interface CommandEvents {
  move: TickEvents
  combat: CombatEvent[]
}

/**
 * Runs one command of a player in a room: one tick of movement, weapon and projectiles. The server
 * and the prediction of the client must both go through here.
 */
export function runCommand(level: Level, combat: Combat, self: Combatant, command: Command): CommandEvents {
  // The dead still fall and slide, but no longer steer.
  const input = self.fighter.health > 0 ? command : { ...command, forward: 0, right: 0, jump: false }
  const move = level.tick(self.player, input, TICK_SECONDS)
  return { move, combat: combat.act(self, command, TICK_SECONDS, command.sequence) }
}
