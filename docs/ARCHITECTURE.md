# Architecture

```
packages/shared   Simulation, collision, map data. No DOM, no Vue, no Three.js.
apps/client       Rendering, input, interface.
apps/server       Colyseus rooms running the shared simulation.
scripts           Lightmap and navigation bakers, room builder, captures, bad network simulator, LAN party.
art               Sources of the modelled rooms: materials, Blender scripts. See VISUAL_PIPELINE.md.
deploy            Production images and web server.
tests             Browser tests.
```

## Frame

1. `Game.frame` (requestAnimationFrame, uncapped) samples the input.
2. `FixedStepLoop` turns elapsed time into 120 Hz ticks, 12 at most per frame.
3. `Level.tick` moves the player (`stepPlayer`), then applies jump pads, teleporters and kill volumes. It returns
   events; it never calls the client. `Combat.tick` runs right after it: weapons, projectiles, targets, items.
4. The camera uses the position interpolated between the last two ticks and the **current** mouse orientation, so
   looking around has no added latency.
5. `Renderer.render` draws. HUD and diagnostics write to the DOM at 30 Hz and 4 Hz.

   Combat events are collected during the ticks, then shown once the camera is in place, so that shots leave the
   muzzle where it is displayed.

## Combat

- `Combat` owns projectiles, targets and items. `Fighter` is one player's health, armor and weapons. Both are plain data.
- Shots leave from the eyes. The client only bends the first moments of a projectile so that it seems to leave the weapon.
- `CombatEvent` is the only thing effects, sounds and the HUD react to.
- The weapon in hand has its own scene and camera, drawn over the arena on a cleared depth buffer, before bloom and FXAA.
- A death is announced by `TrainingSession.onDeath`, whatever its cause. The simulation keeps running meanwhile.
- Every effect is drawn once while loading (`Renderer.warmUp`): the first shot would otherwise freeze for 100 to 250 ms.

## Rooms

`Game` runs either a `TrainingSession` or a `RoomSession`. Both offer the same view of the fight (`state`, `fighter`,
`combat`, `projectiles`, `deadFor`), so camera, weapon, effects and HUD are the same code.

- `runCommand` (shared) is one tick of one player in a room. Server and prediction both go through it.
- `ArenaGame` (server) is the whole match and knows nothing about Colyseus: `ArenaRoom` only connects it to clients.
  `Match` holds the phases, `CommandQueue` the limits on time. All are tested without a network.
- `packages/shared/src/network` holds the message formats, prediction and interpolation, also without Colyseus.
- `Combat.rivalsOf` tells who can be hit and where: rewound on the server, as displayed on the client.
- `RoomEvent` adds to `CombatEvent` what only exists in rooms: shots of others, confirmed hits, kills, phases.
- A room has its own `Level` with the default movement: tuning only affects training.

- `BotSquad` plays the bots of a room before each step, through the same `CommandQueue` as people. See [BOTS.md](BOTS.md).
- `CombatStatistics` counts the shots of everyone. `statistics/career.ts` (client) keeps finished matches in the browser.

- `RoomView` (client) shows a room to people who do not play: `SpectatorSession` live, `ReplaySession` from a recording.
- `Flags` (server) holds the two flags of a match. `Accounts` keeps optional accounts, `accounts/routes.ts` serves them
  over HTTP: see [ACCOUNTS.md](ACCOUNTS.md).

Details in [NETWORKING.md](NETWORKING.md).

## Sound

- `audio/sounds.ts` holds one-shot sounds, `audio/loops.ts` continuous ones. All are computed while loading.
- `CombatSounds` turns events into sounds and follows projectiles, `Ambience` plays the background of the map.
- Effects and ambience have separate volumes, then share a master volume, a hall reverberation and a limiter.

## Developer console

`debug/commands.ts` turns a line of text into calls on a `CommandHost`, which `Game` implements. Movement values and
training options go through the same reactive objects as the menus, so that both always agree.

## Boundaries

- Vue owns menus and panels. `ui/store.ts` is the only bridge to `Game`, which does not know Vue exists.
- `Level` reads its `MovementConfig` live, which is what makes the tuning panel immediate. The capsule size is the
  exception: it is baked into the collision hulls.
- TypeScript sources are consumed directly: by Vite, and by Node.js type stripping. Hence explicit `.ts` imports and
  `erasableSyntaxOnly`. There is no build step for `shared` or `server`.

## Collision

`CollisionWorld` holds one convex hull per solid brush. Player sweeps are exact (`SweptHull`); ray queries go through
Rapier. See [MOVEMENT.md](MOVEMENT.md) and [DECISIONS.md](DECISIONS.md).

## Modes

`MODES` describes each mode with data only: limits, teams, flags, arsenal, ladder of weapons, maps. `RoomRules` is what a room was created with.
`Match` ranks sides, which are players or teams, and never looks at the mode otherwise. The arsenal tells
`Combat` which weapon everyone starts with, whether ammunition counts and which items exist.

## Maps and light

`Game.openMap` replaces the map on the screen: the training one behind the menu, or the one of the room. The simulation of
each map is kept once created, its GPU resources are freed. `Renderer.showMap` frees the old ones last, so that shaders
common to both are not compiled again. Textures of surfaces are the same everywhere and kept.

A map is plain data (`MapDefinition`). `buildMapSurfaces` turns it into visible polygons and lightmap charts, and is
used by both the client and the baker, so they always agree. The client checks two fingerprints at startup: map data
(warning when outdated) and chart layout (error when incompatible).
