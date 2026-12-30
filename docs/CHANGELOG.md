# Changelog

## Unreleased

- FOUNDRY and COOLING of SECTOR 09 are modelled in Blender, like the reactor chamber: a burning furnace, molten metal under
  the floor and a casting crane; tiled walls, coolant tanks and evaporators. A map can have several modelled rooms. `pnpm room [samples] [room...]` builds only some of them.
- UPPER DECK and MAINTENANCE too, so all of SECTOR 09 is modelled: armored gates, an overhead crane and a forgotten rotor
  above; machines behind bars all along the tunnels and around the pit below.
- The six other maps are modelled as well: a tiled rocket on its launch table in SILO 12, a submarine cut in two in
  DRYDOCK 31, wagons and vault doors in TERMINAL 47, a riveted duct in EXHAUST 88, a bolted pump in CISTERN 26, toothed
  rollers and belts in CRUSHER 63. Collisions are the same as before.
- Training targets, health, armor and ammunition are modelled. A target sways on its spring when it is hit.
- The BREACHER throws its shells, the weapon in hand lags behind quick turns, and the camera dips on landing.
- Jumps forgive more: a jump pressed up to 120 ms before landing, or 80 ms after leaving an edge, still counts.
- Steadier frame times: moving things no longer make the graphics card wait, and steam is animated by the graphics card.
- Rooms that cannot be seen from where the player stands are not drawn. Supplies of the same kind are drawn at once, and
  large rooms are made of half as many pieces.
- An announcer: first frag, series, frags in a single life, changes of lead, last minute, last seconds, victory and defeat,
  with their own sounds and volume.
- New video setting, on by default: the resolution of the arena goes down for a moment when the graphics card cannot keep
  60 frames per second. The interface stays sharp.
- The screen is no longer smoothed twice: 3 to 6 more frames per second in HIGH on integrated graphics.
- TRANSFER of SECTOR 09 is modelled too: freight containers, a siding, rolling doors, a monorail hoist, the coils of the
  teleporter gate and what is left of the bridge.
- Other players and bots are operators in heavy suits, modelled in Blender: a welder, a diver and a miner in a gas mask.
  Armor, visor and lamps have the color of the player. They run, strafe, jump, land and aim with both hands on the weapon.
- The operator others see is chosen in the menu, or left to chance.
- Whoever dies falls the way the last hit pushed them, drops the weapon, and stays on the floor for a moment with the lamps
  off. Hits shake whoever takes them, according to the weapon.
- Doors between modelled rooms: half of their frame was black.
- Lighter downloads: 40 MB for a first visit instead of 55, with the same pictures. Relief takes a fifth of the space, and models
  and code are compressed in advance, as much as possible, when the production image is built.
- Changing map often no longer fills the memory of the graphics card: the painted texts of each map stayed in it.
- Changing map takes 2 s instead of 3 with the modelled rooms: materials are kept from one map to the next, and the
  reflections of a room only draw what is around it.
- Maps open faster: about 1.2 s less at startup on the reference computer. The generated textures are the same, made three
  times faster, and the sounds are made while the map arrives.
- HIGH uses FXAA instead of MSAA: about 10 ms less per frame on integrated graphics. MSAA remains a custom choice.
- Accounts: an answer of the server that stops halfway is now reported.
- The server stops with an explanation when its port is taken. `pnpm lan` prints the Windows commands that let other
  computers in when it runs in WSL.
- The game can be installed next to another site, behind the web server that already holds the ports: `TRUSTED_PROXIES`, see
  [DEPLOYMENT.md](DEPLOYMENT.md).

## 0.9.0 (2026-12-29)

- The six weapons are entirely remodelled, with worn paint, gauges, markings and gloved hands. The BREACHER is pumped after
  each shot. Pickups and other players show the same models. The weapon in hand takes the light of the place.
- Three more maps, in every mode of private rooms:
  - EXHAUST 88, platforms above a turbine, for free for all;
  - CISTERN 26, a round reservoir, for duels;
  - CRUSHER 63, an ore plant with two bases, for flags and teams.
- Bots keep to the middle of walkways and brake at the edge of the void.
- `pnpm weapons` rebuilds the weapon models.

## 0.8.0 (2026-12-28)

Rest of milestone M7.

- Three more modes. GUN GAME: each frag gives the next weapon. ROCKET ARENA: DEMOLISHER only, blast jumps are free.
  CAPTURE THE FLAG: bring the flag of the other team home, five captures win.
- A fourth map, TERMINAL 47: two vaults on each side of a train hall, made for flags.
- Mutators in private rooms, with any mode: MOON GRAVITY, DOUBLE SPEED, ENDLESS AMMO.
- Spectators: WATCH next to JOIN ROOM. Follow a player or fly freely. Six at most in each room, besides the players.
- Replays of the last ten matches in STATISTICS: watch, pause, skip, change speed, save as a file, open the file of
  somebody else.
- Optional accounts, on the servers that keep them: a name of your own and rankings of open matches. Nothing needs
  one. See [ACCOUNTS.md](ACCOUNTS.md).
- `pnpm lan` hosts the game for a local network, without the Internet. See [LAN_PARTY.md](LAN_PARTY.md).
- A full room and an unknown code now get different answers.
- Fixed: without a proxy, a server open to the network did not limit addresses at all.

## 0.7.0 (2026-12-28)

First part of milestone M7, and a visual showcase.

- Bots in private rooms: up to 11, three skills. They fight, take items, use jump pads and teleporters.
  See [BOTS.md](BOTS.md).
- Statistics after every finished match, kept in the browser: results, accuracy by weapon, last 30 matches.
- The reactor chamber of SECTOR 09 is entirely modelled: scanned materials, new reactor, turbines, ducts, machines
  behind bars, a burning shaft, light baked by Blender. Collisions are the same as before.
- New video settings: antialiasing, shadows of moving things, texture quality, particles, ambient occlusion, fog, color
  grading, brightness. LOW, MEDIUM and HIGH were redefined.
- Fixed viewpoints and `pnpm views` to compare pictures from one version to the next.
- F3 shows the memory of textures and the size of downloaded assets.

## 0.6.0 (2026-12-28)

Alpha: milestone M6.

- Three more modes: DUEL, TEAM DEATHMATCH, INSTAGIB. The menu chooses the one PLAY looks for.
- Two more maps: SILO 12, small and vertical, and DRYDOCK 31, large and symmetrical. Any of them for the training.
- CREATE ROOM asks for the mode, the map, the number of players, friendly fire and the respawn delay.
- Teams: colors, scores, scoreboard by team, automatic balance between two matches.
- Production setup with Docker: one address for the site and the game, HTTPS with a domain name. Nothing is deployed.
- The server limits how many rooms and players one address can have.
- Items and targets are now in place behind the menu.
- Fixed: light shafts could turn reflecting surfaces black.
- Fixed: Safari refused to capture the mouse when entering a room.

## 0.5.0 (2026-12-28)

Multiplayer combat: milestone M5.

- Free for all in rooms: 2 to 12 players, 10 minutes or 30 frags, overtime when tied, results, next match.
- PLAY joins an open match or opens one. CREATE ROOM stays private.
- All weapons, items, damage, deaths and scores in rooms, decided by the server.
- Your own shots are immediate. Instant weapons hit what you see, up to a ping of about 180 ms.
- Scoreboard on Tab: frags, deaths, assists, ping, score. Match timer, rank and kill feed.
- Other players hold their real weapon. Their shots, projectiles, footsteps and jumps are seen and heard in place.

## 0.4.0 (2026-12-28)

Multiplayer foundation: milestone M4.

- Private rooms of up to 12 players, with a code and an invite link. Movement only, no weapons yet.
- Authoritative server. The local player moves without delay, the others are interpolated.
- Players appear as armored workers with their own color and name.
- Automatic return to the room after a connection loss.
- `pnpm dev:network` simulates latency, jitter and packet loss.
- F3 shows ping, snapshots and corrections in rooms.
- Fixed: running along a wall could freeze a player in the air for up to a third of a second at the joint between two
  blocks. This also affected training.

## 0.3.0 (2026-12-28)

Complete arena: milestone M3.

- Three more weapons: BREACHER, ARC-9, FOUNDRY, with their models, effects, sounds, pickups and ammunition.
- SECTOR 09: broken bridge between TRANSFER and FOUNDRY, blast doors, machinery, control desks with running screens,
  tiled and corrugated walls, signs, light shafts, rotating beacons, floating dust.
- Background sound: machines heard from where they stand, ventilation, distant noises. Projectiles are heard flying.
- Death sequence with its cause. Fire or jump to return.
- HUD: session time, targets destroyed, combat feed. Session report by weapon while Tab is held.
- Developer console in training.
- New settings: ambience volume, camera fall on death.

## 0.2.0 (2026-12-28)

Combat prototype: milestone M2.

- Three weapons with their own first-person models: RIVETER, DEMOLISHER, LANCER. Projectiles, explosions, rocket jumping.
- Health, armor, 28 items and nine training targets in SECTOR 09.
- Hit markers, damage numbers, damage direction, ammunition and weapon display.
- 21 synthesized sound effects, positional, with volume settings.
- Training options: every weapon with unlimited ammunition, no damage taken.
- Key presses shorter than a frame are no longer lost.

## 0.1.0 (2026-12-28)

First playable version: milestones M0 and M1.

- Velocity-based movement: strafe jumping, bunny hopping, circle and ramp jumping, air control, steps, slopes.
- SECTOR 09 with seven areas, three jump pads, a teleporter and a deadly pit.
- Procedural materials, baked lighting, original typography.
- Main menu over the live arena, pause menu, persistent settings, key bindings, crosshair.
- Movement training HUD, diagnostics, live tuning with JSON export.
