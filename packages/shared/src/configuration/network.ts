export const NETWORK = {
  /** Server steps per second. Each one simulates two ticks of every player. */
  serverRate: 60,
  /** Snapshots sent to every player per second. Must divide `serverRate`. */
  snapshotRate: 30,
  maxPlayers: 12,
  /** People watching a room, besides its players. */
  maxSpectators: 6,
  /** Other players are shown this far in the past, seconds: three snapshots. */
  interpolationDelay: 0.1,
  /** Longest time other players keep moving without news, seconds. */
  maxExtrapolation: 0.1,
  /** Instant shots look for opponents this far in the past at most, seconds. */
  maxRewind: 0.3,
  /** Time given to a player who lost the connection, seconds. */
  reconnectionTime: 20,
} as const
