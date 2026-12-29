# Project status

Updated 2026-12-29.

**Current state**: M7 and the visual showcase (reactor chamber of SECTOR 09) were played by the owner, who asked for better
weapons, then more maps. Both are built and wait for a playtest: six remodelled weapons, EXHAUST 88, CISTERN 26, CRUSHER 63.

## Implemented

- Monorepo, tooling, tests, Docker Compose for development, production images. Nothing is deployed.
- 120 Hz simulation with render interpolation, shared by client and server.
- Movement: acceleration, friction, strafe jumping, bunny hopping, air control, ramps, slopes, steps, collision.
- Seven maps with baked lighting: SECTOR 09 and EXHAUST 88 for everyone for themselves, SILO 12 and CISTERN 26 for duels, DRYDOCK 31
  for teams, TERMINAL 47 and CRUSHER 63 for flags. See [MAP_DESIGN.md](MAP_DESIGN.md).
- Six weapons modelled in Blender with baked textures, held by gloved hands, on the floor and by other players: RIVETER, DEMOLISHER,
  LANCER, BREACHER, ARC-9, FOUNDRY.
- Projectiles, explosions, rocket jumping. Health, armor, items, training targets in every map.
- Death sequence with its cause, then return by firing, jumping or waiting.
- 27 synthesized sound effects and 11 continuous sounds: weapons, projectiles in flight, background of the arena.
- Combat HUD: health, armor, ammunition, hit markers, damage numbers, damage direction, session time,
  targets destroyed, combat feed. Session report by weapon (Tab).
- Developer console in training.
- Rooms of 12 players: open matches (PLAY) or private ones with a code and an invite link. Prediction, reconciliation,
  interpolation, reconnection, three modelled operators with names. See [NETWORKING.md](NETWORKING.md).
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
- Reactor chamber, FOUNDRY, COOLING and TRANSFER of SECTOR 09 modelled in Blender with scanned CC0 materials and light baked by Cycles, around
  unchanged collisions. LOW, MEDIUM, HIGH and CUSTOM video settings. See [VISUAL_PIPELINE.md](VISUAL_PIPELINE.md).
- Main menu, pause menu, persistent settings, key bindings, crosshair.
- Movement training HUD (F4), diagnostics (F3), live tuning with JSON export (F2).

## Partially implemented

- Players pass through each other, on purpose (decision 15).
- Frag and time limits are fixed in the code. The map stays the same from one match to the next.
- The new visual quality exists in the reactor chamber, FOUNDRY, COOLING and TRANSFER of SECTOR 09, and in the weapons. UPPER
  DECK, MAINTENANCE, the other maps and the training targets keep the older look: the limit shows at the doors.
- The look of a player depends on their seat and cannot be chosen. Someone killed disappears in a burst, without a body.
- The specification also lists more sounds for the alpha: not done.
- Sound: no announcer and no music.

## Not started

- Live weapon tuning.
- "Advanced map tooling" and "community features" of the specification, which does not say what they are. Exchanging
  replay files is the only part that exists. Ask the owner first.

## Verification

Last full run: 2026-12-29. The lines marked (0.8.0) were not run again since.

| Check                                                                                                            | Result                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`, `pnpm typecheck`                                                                                    | Pass                                                                                                                                                                        |
| `pnpm test`                                                                                                      | 811 of 811. Five more only concern maps with flags and are skipped for the others. The bot tests time out when something else uses the processor                            |
| `pnpm test:e2e` (production build and security policies, Chromium)                                               | 19 of 20 in the full run, two at a time. "Two players meet" picked the wrong button: corrected, it passed next to three others                                              |
| Captures of the six weapons and of 15 views in the three new maps                                                | Looked at, MEDIUM, software rendering                                                                                                                                       |
| The three operators: standing, running, strafing, in the air, aiming up and down, and in a match with seven bots | Looked at in HIGH, in Chrome on an Intel Iris Xe                                                                                                                            |
| FOUNDRY, COOLING and TRANSFER: their views and the doors between them                                            | Looked at in HIGH, in Chrome on an Intel Iris Xe. Frame times in [VISUAL_PIPELINE.md](VISUAL_PIPELINE.md)                                                                   |
| Whole matches between bots                                                                                       | CRUSHER 63: 8 with flags, 3 won by FURNACE and 5 by COOLANT, in 4 to 7 minutes. CISTERN 26: 4 duels. EXHAUST 88: 2 since bots brake at the edge, one death in ten is a fall |
| (0.8.0) Production containers on other ports, on this computer                                                   | 20 of 20 with the same tests. Accounts survive a restart, the rest of the disk is read-only                                                                                 |
| (0.8.0) `pnpm room`, from the Docker image                                                                       | The room is built again entirely                                                                                                                                            |
| (0.8.0) Chrome on Windows, Intel Iris Xe, 1858×959, in TERMINAL 47                                               | LOW 4.8 to 7.3 ms, MEDIUM 8.2 to 9.7 ms, HIGH 16.2 to 18.0 ms per frame                                                                                                     |
| (0.8.0) LAN party                                                                                                | Played in an isolated network without the Internet, on one computer                                                                                                         |
| (0.8.0) Chrome on Windows, Intel Iris Xe, 1858×903, in the reactor chamber                                       | LOW 6.4 to 7.7 ms, MEDIUM 11 to 13 ms, HIGH 19 to 24 ms per frame, see [VISUAL_PIPELINE.md](VISUAL_PIPELINE.md)                                                             |

Pending verification:

- Frame times with the new weapons and in the three new maps: no graphics card was available for these measures.
- The operators as seen by someone playing, and how well their colors tell teams apart in every map.
- FOUNDRY, COOLING and TRANSFER while playing: only still pictures were looked at.
- The new weapons in motion: only still pictures were looked at, not the recoil nor the pump of the BREACHER.
- The three new maps with people.
- Rooms with real people on different machines and networks. So far: simulated players and simulated latency.
- 144 FPS on a mid-range gaming GPU. Render times in SILO 12 and DRYDOCK 31, and in a full match in the reactor chamber.
- Safari on a Mac: only its engine, WebKit, was tested, on Linux.
- Firefox and WebKit since 0.6.0, and with a real graphics card: the textures of the reactor chamber were only decoded in
  Chromium.
- HTTPS with a real domain name.
- LAN party from a second physical computer, and the Windows commands of [LAN_PARTY.md](LAN_PARTY.md).
- New modes, mutators and spectators with people. TERMINAL 47 was only played by bots: 12 simulated matches, all
  ended by five captures in 3 to 8 minutes, 8 won by FURNACE and 4 by COOLANT.
- The balance of the new maps and modes. Only simulated players fought in them.
- Sessions longer than a few minutes.

## Known issues

- HIGH preset runs at about 50 FPS on an Intel Iris Xe. MEDIUM is the default for that reason.
- The modelled rooms add about 36 MB to the first visit, the weapons 11 MB and the operators 5 MB.
- With packet loss, other players sometimes freeze for an instant, then catch up.
- Above a ping of about 180 ms, instant weapons no longer hit what the screen shows.
- Someone late can hit a player who reached cover up to 300 ms ago.
- Projectiles of others are shown until the server announces their explosion: at close range they may seem to pass
  through somebody first.
- Players walk through training targets.
- Bots keep paths made for the usual movement: they are clumsier with MOON GRAVITY and DOUBLE SPEED.
- Friends can inflate a ranking by losing on purpose in an open duel.
- Accounts need HTTPS as soon as the site is public. A forgotten password cannot be recovered.
- Changing map takes about 0.4 s on the reference computer.
- The client is 5.7 MB of JavaScript (2.1 MB compressed), mostly the Rapier physics engine.

## Technical debt

- Collision broad phase is a linear scan, fine for hundreds of brushes.
- Lighting must be rebaked by hand after a map change. A test catches omissions.
- Without a graphics card, SECTOR 09 loads in about 20 s, and each modelled room adds 2 s of reflections. Browser tests allow
  120 s, for two arenas at once. With one, it takes about 5 s, most of it to decode textures.
- The models of the rooms follow the collisions partly by hand. A test only says that the map changed since.
- The shadow of moving things goes through floors within its reach (`shadowedLight.ts`).

## Architectural decisions

See [DECISIONS.md](DECISIONS.md). The two to know: player sweeps do not use Rapier, and lighting is baked offline.

## Next recommended tasks

1. Playtest of the weapons and of the three new maps. Measure frame times on a real graphics card.
2. UPPER DECK and MAINTENANCE of SECTOR 09 in the quality of the reactor chamber. Then the players.
3. Decide what "advanced map tooling" and "community features" should be, or drop them.

## Local development commands

`pnpm install`, `pnpm dev`, `pnpm lan`, `pnpm dev:network`, `pnpm test`, `pnpm test:e2e`, `pnpm test:browsers`, `pnpm lint`, `pnpm typecheck`, `pnpm bake`,
`pnpm room`, `pnpm weapons`, `pnpm views`. Details in the
[README](../README.md).

## Current tuning values

Ground speed 8.5, ground acceleration 14, friction 6, stop speed 2.5, air acceleration 1.5, air control 45, gravity 22,
jump velocity 7.5, ramp launch speed 5, step height 0.35, max slope 46°. Automatic bunny hopping on.
Units and effects: [MOVEMENT.md](MOVEMENT.md). Weapons: [WEAPONS.md](WEAPONS.md).
