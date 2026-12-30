# Project status

Updated 2026-12-30.

**Current state**: the weapons and the three newest maps were played by the owner, who then asked for better players, jumps,
frame times, and maps in the quality of the reactor chamber. All of it is built and waits for a playtest.

## Implemented

- Monorepo, tooling, tests, Docker Compose for development, production images. Online for tests since 2026-12-30, next to
  other sites of the owner, see [DEPLOYMENT.md](DEPLOYMENT.md).
- 120 Hz simulation with render interpolation, shared by client and server.
- Movement: acceleration, friction, strafe jumping, bunny hopping, air control, ramps, slopes, steps, collision.
- Seven maps with baked lighting: SECTOR 09 and EXHAUST 88 for everyone for themselves, SILO 12 and CISTERN 26 for duels, DRYDOCK 31
  for teams, TERMINAL 47 and CRUSHER 63 for flags. See [MAP_DESIGN.md](MAP_DESIGN.md).
- Six weapons modelled in Blender with baked textures, held by gloved hands, on the floor and by other players: RIVETER, DEMOLISHER,
  LANCER, BREACHER, ARC-9, FOUNDRY.
- Projectiles, explosions, rocket jumping. Health, armor, items, training targets in every map.
- Death sequence with its cause, then return by firing, jumping or waiting.
- 32 synthesized sound effects and 11 continuous sounds: weapons, projectiles in flight, background of the arena.
- Combat HUD: health, armor, ammunition, hit markers, damage numbers, damage direction, session time,
  targets destroyed, combat feed. Session report by weapon (Tab).
- Developer console in training.
- Rooms of 12 players: open matches (PLAY) or private ones with a code and an invite link. Prediction, reconciliation,
  interpolation, reconnection, three modelled operators to choose from, with names, reactions to hits and falls. See [NETWORKING.md](NETWORKING.md).
- Free for all, duel, team deathmatch, instagib, capture the flag, gun game, rocket arena: weapons, damage, items, deaths and scores decided by the server, lag
  compensation, overtime, results, next match, scoreboard (Tab), kill feed.
- Private rooms with their own mode, map, size, friendly fire and respawn delay. Limits for each address. See [GAME_DESIGN.md](GAME_DESIGN.md).
- Shots, projectiles, footsteps and jumps of other players, seen and heard in place.
- Bots in private rooms, in every map and mode, with three skills. See [BOTS.md](BOTS.md).
- Statistics of finished matches, kept in the browser, with replays of the last ten that can be saved as files.
- Mutators in private rooms: moon gravity, double speed, endless ammo.
- Spectators: six in each room, following a player or flying.
- Optional accounts and rankings of open matches, in SQLite. See [ACCOUNTS.md](ACCOUNTS.md).
- LAN party without the Internet: `pnpm lan`. See [LAN_PARTY.md](LAN_PARTY.md).
- Seven maps modelled in Blender with scanned CC0 materials and light baked by Cycles, around unchanged collisions. LOW,
  MEDIUM, HIGH and CUSTOM video settings, and a resolution that follows the graphics card. See
  [VISUAL_PIPELINE.md](VISUAL_PIPELINE.md).
- Training targets, health, armor and ammunition modelled the same way.
- Main menu, pause menu, persistent settings, key bindings, crosshair.
- Movement training HUD (F4), diagnostics (F3), live tuning with JSON export (F2).

## Partially implemented

- Players pass through each other, on purpose (decision 15).
- Frag and time limits are fixed in the code. The map stays the same from one match to the next.
- Sound: the announcer has sounds and texts, but no recorded voice. No music, which the specification calls optional.

## Not started

- Live weapon tuning.
- "Advanced map tooling" and "community features" of the specification, which does not say what they are. Exchanging
  replay files is the only part that exists. Ask the owner first.

## Verification

Last full run: 2026-12-30. The lines marked (0.8.0) were not run again since.

| Check                                                                                                            | Result                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`, `pnpm typecheck`                                                                                    | Pass                                                                                                                                                                                                                       |
| `pnpm test`                                                                                                      | 847 of 847. Five more only concern maps with flags and are skipped for the others. The bot tests time out when something else uses the processor                                                                           |
| `pnpm test:e2e` against the production containers, HTTPS with a local certificate, Chromium                      | 20 of 20, in several runs, without a graphics card                                                                                                                                                                         |
| The six weapons: carried and fired                                                                               | Looked at frame by frame in HIGH, in Chrome on an Intel Iris Xe                                                                                                                                                            |
| The three operators: standing, running, strafing, in the air, aiming up and down, and in a match with seven bots | Looked at in HIGH, in Chrome on an Intel Iris Xe                                                                                                                                                                           |
| The seven maps: their views, and pictures from every spawn point                                                 | Looked at in HIGH, in Chrome on an Intel Iris Xe                                                                                                                                                                           |
| Whole matches between bots                                                                                       | CRUSHER 63: 8 with flags, 3 won by FURNACE and 5 by COOLANT, in 4 to 7 minutes. CISTERN 26: 4 duels. EXHAUST 88: 2 since bots brake at the edge, one death in ten is a fall                                                |
| Matches with seven bots in the seven maps, HIGH, in Chrome on an Intel Iris Xe, 1858×903                         | 56 to 60 frames per second, see [VISUAL_PIPELINE.md](VISUAL_PIPELINE.md). One match was watched until its end                                                                                                              |
| Compression and limits of the production web server                                                              | The 43 compressed files give back the originals. Invented addresses do not get around the limits, and the game server cannot be reached directly                                                                           |
| (0.8.0) Restart of the production containers                                                                     | Accounts survive it, the rest of the disk is read-only                                                                                                                                                                     |
| (0.8.0) `pnpm room`, from the Docker image                                                                       | The room is built again entirely                                                                                                                                                                                           |
| (0.8.0) Chrome on Windows, Intel Iris Xe, 1858×959, in TERMINAL 47                                               | LOW 4.8 to 7.3 ms, MEDIUM 8.2 to 9.7 ms, HIGH 16.2 to 18.0 ms per frame                                                                                                                                                    |
| Online, behind the web server of other sites                                                                     | Certificate, compression and limits checked: each visitor has their own, invented addresses do not help. A room with bots opened in Chrome, 51 to 55 ms of ping. Two simulated players meet by invitation (one test of 20) |
| `pnpm lan` in WSL                                                                                                | Two simulated players meet, on one computer. Windows reaches the address of WSL                                                                                                                                            |
| (0.8.0) Chrome on Windows, Intel Iris Xe, 1858×903, in the reactor chamber                                       | LOW 6.4 to 7.7 ms, MEDIUM 11 to 13 ms, HIGH 19 to 24 ms per frame, see [VISUAL_PIPELINE.md](VISUAL_PIPELINE.md)                                                                                                            |

Pending verification:

- The modelled maps, the operators and the announcer as seen and heard by someone playing. Nobody has listened to the new
  sounds: only their waveform was checked.
- How well the colors of the operators tell teams apart in every map.
- The six maps other than SECTOR 09 with people.
- Rooms with real people on different machines and networks. So far: simulated players and simulated latency.
- 144 FPS on a mid-range gaming GPU: no dedicated graphics card was available.
- Safari on a Mac: only its engine, WebKit, was tested, on Linux.
- Firefox beyond three tests (two players, movement, weapons), and with a real graphics card. WebKit since 0.6.0: it does not
  start on the current computer.
- LAN party from a second physical computer, and the Windows commands of [LAN_PARTY.md](LAN_PARTY.md).
- New modes, mutators and spectators with people. TERMINAL 47 was only played by bots: 12 simulated matches, all
  ended by five captures in 3 to 8 minutes, 8 won by FURNACE and 4 by COOLANT.
- The balance of the new maps and modes. Only simulated players fought in them.
- Sessions longer than a few minutes.

## Known issues

- HIGH gives 56 to 60 FPS on an Intel Iris Xe in 1858×903, at 80 to 100% of the resolution. TERMINAL 47 is the slowest.
  MEDIUM stays the default for that reason. The render resolution setting above 1 is beyond this chip in HIGH.
- The first visit downloads 40 MB: 16 MB of rooms, 12 MB of weapons and operators, 10 MB of materials, 2 MB of code. Another
  map then adds 5 to 13 MB.
- With packet loss, other players sometimes freeze for an instant, then catch up.
- Above a ping of about 180 ms, instant weapons no longer hit what the screen shows.
- Someone late can hit a player who reached cover up to 300 ms ago.
- Projectiles of others are shown until the server announces their explosion: at close range they may seem to pass
  through somebody first.
- Players walk through training targets.
- Bots keep paths made for the usual movement: they are clumsier with MOON GRAVITY and DOUBLE SPEED.
- Friends can inflate a ranking by losing on purpose in an open duel.
- Accounts need HTTPS as soon as the site is public. A forgotten password cannot be recovered.
- Changing map takes about 2 s on the reference computer, most of it to decode the light of the rooms.
- The client is 5.7 MB of JavaScript (1.6 MB compressed), mostly the Rapier physics engine.

## Technical debt

- Collision broad phase is a linear scan, fine for hundreds of brushes.
- Lighting must be rebaked by hand after a map change. A test catches omissions.
- Without a graphics card, SECTOR 09 loads in about 30 s: each modelled room takes 3 s of reflections. Browser tests allow
  120 s, for two arenas at once. With one, it takes about 5 s, most of it to decode textures.
- The models of the rooms follow the collisions partly by hand. A test only says that the map changed since.
- The shadow of moving things goes through floors within its reach (`shadowedLight.ts`).

## Architectural decisions

See [DECISIONS.md](DECISIONS.md). The two to know: player sweeps do not use Rapier, and lighting is baked offline.

## Next recommended tasks

1. Playtest of 0.9: the seven modelled maps, the jumps, the announcer, and frame times on other computers.
2. Play online with people on different networks, before giving the address to more of them.
3. Decide what "advanced map tooling" and "community features" should be, or drop them.

## Local development commands

`pnpm install`, `pnpm dev`, `pnpm lan`, `pnpm dev:network`, `pnpm test`, `pnpm test:e2e`, `pnpm test:browsers`, `pnpm lint`, `pnpm typecheck`, `pnpm bake`,
`pnpm room`, `pnpm weapons`, `pnpm views`. Details in the
[README](../README.md).

## Current tuning values

Ground speed 8.5, ground acceleration 14, friction 6, stop speed 2.5, air acceleration 1.5, air control 45, gravity 22,
jump velocity 7.5, late jump 0.08 s, ramp launch speed 5, step height 0.35, max slope 46°. Automatic bunny hopping on.
Units and effects: [MOVEMENT.md](MOVEMENT.md). Weapons: [WEAPONS.md](WEAPONS.md).
