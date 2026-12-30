# Networking

Rooms of up to 12 players, in any mode and map. The server decides everything; clients predict and display.

## Flow

| Step             | Where                               | What happens                                                                        |
| ---------------- | ----------------------------------- | ----------------------------------------------------------------------------------- |
| Command, 120 Hz  | `RoomSession.tick`                  | Keys, fire, weapon and view of one tick, numbered, with the time shown on screen    |
| Prediction       | `Prediction.predict`                | The local player moves and fires at once, with the same `runCommand` as the server  |
| Message, 60 Hz   | `encodeCommands`                    | 6 bytes, then 14 per tick. Clients never send positions, hits or scores             |
| Authority, 60 Hz | `ArenaGame.advance`, `CommandQueue` | Two commands per step and per player, checked then simulated                        |
| Snapshot, 30 Hz  | `ArenaRoom.step`, Colyseus schema   | Public state: players, scores, phase, available items. Only what changed            |
| Status, 30 Hz    | `encodeStatus`                      | Private: exact movement, health, armor, ammunition, last command taken into account |
| Effects          | `encodeEffects`                     | Shots and explosions, 30 bytes each. Clients compute where shots end                |
| Rare messages    | `RoomMessages`                      | `hit`, `hurt`, `kill`, `flag`, `collected`, `report`                                |
| Reconciliation   | `Prediction.reconcile`              | Compares with the past prediction. If different, replays every later command        |
| Other players    | `PoseHistory`, `ServerClock`        | Shown 100 ms in the past, between two snapshots. Carry on for 100 ms without news   |

Constants are in [configuration/network.ts](../packages/shared/src/configuration/network.ts), messages in
[messages.ts](../packages/shared/src/network/messages.ts).

## Lag compensation

Each command carries the server time at which the others were displayed. For instant weapons, the server looks for
opponents where they were at that moment, 300 ms back at most whatever the client claims. This covers a ping of about
180 ms; beyond, moving targets must be led. Projectiles are not compensated: they hit people where they really are, and
the client waits for the server before showing that one hit somebody.

The price is the usual one: a victim can be hit up to 300 ms after reaching cover.

What is predicted: movement, weapon, ammunition, own shots, own projectiles and their explosions on walls, blast jumps.
What waits for the server: damage given and received from others, deaths, items, scores.

## What the server refuses

- A malformed, oversized (1 KB) or unknown message, or more than 180 messages a second: disconnected.
- Time: commands run no faster than time goes. A late client may catch up 300 ms, which is also all that a cheater
  sending more commands can gain, once.
- Weapons never found, shots faster than the weapon allows or without ammunition: the simulation ignores them.
- After 300 ms without commands, the player is simulated with released keys. Nobody hangs in the air.
- Nicknames are limited to 16 visible characters. Private rooms are only reachable with their 5-character code.
- An unknown operator is replaced by that of the seat. It only changes what the others see.
- Unknown modes and incomplete or impossible rules (`parseRules`): the room is not created. For an open match the client
  only names the mode, and the server chooses the map.
- 50 rooms and 100 bots at most. From one address, 40 requests for a room each minute and 24 players at once.

The address comes from the `X-Real-IP` header, which anyone can write: a public server must stay behind a proxy that
replaces it, as in [DEPLOYMENT.md](DEPLOYMENT.md). Requests from the computer of the server itself are not limited. When
`HOST` opens the server to a network without a proxy, everyone shares the same limits.

The token of an optional account comes with the request to join, see [ACCOUNTS.md](ACCOUNTS.md).

## Joining

`filterBy(['mode'])` makes Colyseus look for an open match of the same mode. The state of the room names its map and
rules. The client loads that map, then starts predicting: what the server sends meanwhile is ignored, except the state.

A room without a free seat answers `ROOM_FULL` (4409): the client looks for another open match, or offers to watch.

## Spectators and replays

`joinById(code, { watch: true })` takes no seat: the client receives the state, effects, kills and flags, and what it
sends is ignored. `RoomView` displays them, for spectators as for replays. A `Recorder` writes the same information
during each match, and `ReplaySession` feeds it back. Nothing is recorded on the server.

## Mutators

They are part of the rules in the state of the room. Server and prediction both derive the movement and the arsenal
from them (`movementOf`, `arsenalOf`), so neither needs to announce anything else.

## Interruptions

A player who loses the connection keeps the same body for 20 s, marked NO SIGNAL, and comes back to it automatically.
In the first five seconds of a room, or after 20 s, the game returns to the menu. Closing the page leaves at once.

## Testing a bad connection

```bash
pnpm dev:network 150 40 1
```

Adds 150 ms of latency, 40 ms of jitter and 1% of loss in front of the local server. Then open
http://localhost:5173/?server=http://localhost:2568 (development build only). F3 shows ping, snapshots, commands waiting
and corrections.

Measured on 2026-12-28 with four simulated players aiming at what they see, running and jumping. They could not die, to
count only the compensation. "Granted" is the damage confirmed by the server out of the damage seen on the screen:

| Round trip, jitter, loss | Granted |
| ------------------------ | ------- |
| 2 ms, 0 ms, 0%           | 98%     |
| 80 ms, 20 ms, 0%         | 98%     |
| 80 ms, 20 ms, 1%         | 98%     |
| 160 ms, 40 ms, 0%        | 96%     |
| 260 ms, 60 ms, 0%        | 29%     |

With real deaths it is lower, since shots leaving after the death of either side do not count.

Received by each player during a fight: 6.4 KB/s with 4 players, 14.4 KB/s with 12. The server used 10% of one core for
12 players.

With 1% of loss or more, other players sometimes freeze for an instant, then catch up: a lost packet delays all the
following ones over WebSocket.

## Precision

`Math.sin` and `Math.cos` can differ in the last bit between browsers and Node.js, hence the tolerance when comparing
(5 mm, 0.02 m/s).
