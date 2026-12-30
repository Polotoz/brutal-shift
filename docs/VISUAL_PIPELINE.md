# Visual pipeline

How the modelled rooms of the maps, the weapons, the operators and the pickups are made and drawn. The reactor chamber of
SECTOR 09 is the quality reference. Every map is modelled; the older look, generated from the brushes, only remains for
a new map until it has its own rooms.

## Principle

Collision brushes stay the only truth of a map. A map may name **modelled rooms** (`MapDefinition.rooms`): inside its
volumes the client does not draw the brushes, but a model made in Blender. The simulation, the server and the bots never
know. Walls and pillars of the model lie exactly on the collision surfaces and gain their depth from hollows behind them;
within reach of a player nothing stands more than a few centimeters in front of what collides.

## Files

| Path                                                       | Content                                                           |
| ---------------------------------------------------------- | ----------------------------------------------------------------- |
| `art/materials/materials.json`, `build.py`                 | Material library: sources, scale, adjustments                     |
| `art/blender/kit.py`                                       | Geometry kit: chamfered boxes, pipes, lathes, texture coordinates |
| `art/blender/sector_09_*.py`, `hall.py`                    | The rooms themselves: shapes and lights, and what they share      |
| `art/blender/arena.py`                                     | Dresses a whole map by itself, from its brushes                   |
| `art/blender/{silo_12,drydock_31,terminal_47...}.py`       | What is unique to each of the six other maps                      |
| `art/blender/build.py`, `Dockerfile`                       | Light bake and export                                             |
| `art/blender/sector-09-reactor.blend`                      | Same room as an editable Blender file, written by the build       |
| `scripts/build-room.ts`                                    | Runs everything and compresses the model                          |
| `apps/client/public/assets/{rooms,materials,basis}`        | What the game downloads                                           |
| `apps/client/src/rendering/{rooms,roomMaterials}.ts`       | Loading and materials                                             |
| `apps/client/src/rendering/pipeline.ts`                    | Ambient occlusion, bloom, antialiasing, last pass                 |
| `apps/client/src/rendering/{toneMapping,shadowedLight}.ts` | Color grading, shadows of moving things                           |
| `apps/client/src/debug/viewpoints.ts`                      | Fixed cameras for comparisons                                     |

## Commands

Once, for the tools (Blender 5.3 as a Python module and the KTX compressor, about 2 GB):

```bash
docker build -t brutal-shift-blender art/blender
```

After changing the geometry, the lights or the texts of the map, or the model itself:

```bash
pnpm room
```

`pnpm room 6 sector-09-foundry` is a quick draft of one room, with more noise. A test fails when the room is older than its map.

After changing a material (sources are downloaded to the given folder the first time):

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/project" brutal-shift-blender python /project/art/materials/build.py /project/captures/sources paint
```

To compare pictures, with `pnpm dev` running: `pnpm views <folder> <low|medium|high> [view...]` writes to `captures/`.
`http://localhost:5173/?view=ground-combat&preset=high` shows one view on a real graphics card. Both only exist in
development.

A change made by hand in the `.blend` file is lost at the next build: shapes belong in the Python files.

## Weapons

The six weapons and the gloves are modelled in code, then every surface is baked into its own textures.

| Path                                                    | Content                                                           |
| ------------------------------------------------------- | ----------------------------------------------------------------- |
| `art/blender/weapon_kit.py`                             | Surfaces with worn edges and dirt, shapes, painted markings, bake |
| `art/blender/weapons.py`                                | The weapons and the hands                                         |
| `art/blender/operators.py`                              | The three operators other players look like, with their bones     |
| `scripts/build-weapons.ts`                              | Runs Blender, compresses models, makes the simplified ones        |
| `apps/client/public/assets/weapons`                     | What the game downloads                                           |
| `apps/client/src/rendering/{weaponModels,viewModel}.ts` | Loading, materials, weapon in hand                                |
| `apps/client/src/rendering/floorLight.ts`               | Color of the baked light under the player, which tints the weapon |

After changing a shape or a surface: `pnpm weapons [name...]`, with the names of the weapons, `hands`, `foreman`, `diver`,
`lampman`, or `target`, `canister`, `plate` and `crate`, which are in `art/blender/props.py`: the training target and what
lies on the ground. These four only have the simplified model, with textures of 1024 pixels.
`SIZE=1024 SAMPLES=4 pnpm weapons riveter` is a quick draft. Everything takes about half an hour on eight cores.

Each model has three parts at most: `body`, `slide` which moves when firing, and `glow` whose color says which weapon it is.
`-far` files have about a seventh of the triangles, for pickups and for other players, and share the same textures.
Nothing comes from a third party, and none of them copies a real weapon.

Color is 2048 pixels wide, relief and roughness 1024: at full size, relief alone was 12 MB of a 20 MB download. With
the operators and the props, all of it is now 12 MB, and the menu waits for it.

## Operators

Other players look like the operator they chose in the menu, or that of their seat: the three only differ by the helmet, the back and the cloth.
They are made like the weapons, with `body` in its own colors, `slide` in the color of the player and `glow` for the lamps.
Both hands wrap the same grip and support as the gloves of the player, so every weapon fits.

The model holds 15 bones and no animation. `operatorPose.ts` works out each frame: feet go back with the ground and come
ahead through the air in the direction of the run, knees absorb landings, elbows bend so that hands stay on the weapon.
Each operator is about 14,000 triangles in three draws, plus the weapon and the name. In HIGH on an Intel Iris Xe, three
of them in view of the reactor cost 0.6 ms, eleven at once 5 ms. Posing eleven takes 0.1 ms of processor.

A hit gives the torso a push that a spring takes back. Nobody sends it: the client knows where the shots it shows end.
`operatorFall.ts` takes over at death, from the bones as they are: knees give way, the body topples toward its back or its
belly and the weapon drops. `remotePlayers.ts` finds the floor and a direction without a wall. Four bodies at most, for
three seconds, with the lamps off: nobody must take them for opponents.

`pnpm weapons foreman` also draws the portrait of the menu.

## Materials

Physically based, from CC0 scans ([ASSET_LICENSES.md](ASSET_LICENSES.md)). Each one has a color map (sRGB), a normal map
and one packed map (occlusion, roughness, metalness), at real scale: `tile` in `materials.json` is its size in meters.
Averages are brought to a known brightness so that all materials answer alike to the light.
KTX2 stays compressed in the memory of the graphics card: UASTC for the baked light, the smaller ETC1S for the rest. Relief
in ETC1S takes a fifth of the space, and pictures of twelve places and of the six weapons showed no difference. The baked light
in ETC1S puts mauve and green stains on grey walls: do not try it again. The decoder
writes functions as it runs, which the security policy of the site forbids. It is therefore alone in a worker with its
own address and policy (`textureLoader.ts`, `deploy/Caddyfile`). Browser tests use the policies of production.

The shader adds large stains read from the enlarged texture itself, which hides repetitions; wet patches on the floor;
and reflections corrected for the shape of the room and faded in dark corners.

## Several rooms

Each room has its own lightmap, its own reflections and its own meshes, and shares its textures with the others. Rooms meet
in the middle of the walls between them, and each one only draws its half of a door frame. `hall.py` turns the boxes of a hall into panels, slabs, pillars and alcoves by
itself; the file of each room only adds what is unique to it. The room of the player is drawn first, since it hides most
of the others.

Rooms out of sight are not drawn. `doorways.ts` finds the openings that the brushes leave where two rooms touch, then
follows them from the camera, each one seen through the one before. Nobody has to list the doors. A test looks from 90
places of each map, in every direction, and fails when a ray reaches a room that would not be drawn. In HIGH on an Intel
Iris Xe, this saves 0.3 to 2 ms of the graphics card in SECTOR 09, and up to 1.7 ms of the processor.

## Whole maps

`arena.py` gives a model to everything that `MapBuilder` can make: walls become panels, decks get joists, containers,
posts, barriers, lamps, cabinets and fans are recognized by their size and material. It also looks for places where a wall
has nothing in front of it, enough rock behind it and a floor below, and opens a hollow full of machinery there. Faces
that something stands against are left out. The script of a map then only has to:

- say which brushes it models itself (`is_custom`): the rocket, the submarine, the crusher;
- choose what the hollows contain and the paint of the containers;
- model those pieces, inside the brushes that collide.

To start with a new map: name its rooms in `MapDefinition.rooms`, write a script of twenty lines like the top of
`silo_12.py`, and run `pnpm room 6 <room>`. Rooms whose names only differ by their last word share a script. `LIGHTMAPS`
asks for a larger light map than 2048 pixels. In a large room, materials with more than 5000 triangles are exported in quarters, so that what is behind the
camera is not drawn. The others stay whole: each thing to draw costs the processor about 25 µs, and a hall in quarters had
150 of them for 20 materials.

The depth of the room around the player is drawn first, in one piece for each quarter. `BatchedMesh` was tried for the
colors, to draw each material once: there were three times fewer calls, but each cost more and the graphics card needed
1.5 ms longer.

## Light

Baked by Cycles with six bounces, from lamps placed where the model shows one, then denoised. A small constant keeps the
darkest corner readable. The lightmap uses the same scale as the ones of `pnpm bake`.

`pnpm room 24` takes 3 to 6 minutes for a room, and 13 to 16 minutes with a light map of 3072 pixels.

Moving things are not in the lightmap. One weak lamp follows the player and gives them a shadow, which also takes away
part of the baked light. That shadow goes through floors within its reach: known limit.

## Effects and settings

| Setting                  | LOW  | MEDIUM | HIGH | Notes                                                                     |
| ------------------------ | ---- | ------ | ---- | ------------------------------------------------------------------------- |
| Render resolution        | 0.7  | 1      | 1    |                                                                           |
| Antialiasing             | FXAA | FXAA   | FXAA | MSAA costs about 10 ms more: only in CUSTOM                               |
| Shadows of moving things | Off  | 1024   | 2048 |                                                                           |
| Texture quality          | Low  | High   | High | Low drops the largest size: a quarter of the memory                       |
| Surface relief           | Off  | On     | On   | Off also hides bolts and rivets                                           |
| Particles                | Low  | High   | High | Low keeps every flame, but a third of the smoke and a quarter of the dust |
| Ambient occlusion        | Off  | Off    | On   | Half resolution, from the depth only                                      |
| Bloom                    | Off  | Off    | On   | Only what is brighter than a lit wall: lamps, the reaction, shots         |

Fog, color grading and brightness are personal choices that no preset changes. Any change by hand switches to CUSTOM.
There is no motion blur, no chromatic aberration and no depth of field.

**Lower the resolution to keep 60 FPS**, on by default with every preset, measures the graphics card with a timer query.
Above 13.5 ms for a picture, the arena is drawn at 90%, 80%, 70% then 60% of the render resolution; it goes back up when
there is room again. Some computers miss frames well below that: when more than 8% of them come late, the limit goes down,
to 10.5 ms at least. The interface keeps the full resolution. F3 shows the current share. Without timer queries, which
not every browser offers, nothing changes. Fixed viewpoints never use it, so that measures stay comparable.

The canvas has no antialiasing of its own. It was only useful to the weapon, drawn last, but its samples were gathered at the
end of every picture, outside of what the timer sees: up to 7 frames out of 60 on an Intel Iris Xe. The weapon is now drawn
in the picture of the arena after ambient occlusion, and shares its FXAA and its bloom.

Whatever changes at each frame goes through `changingValues.ts`: three copies of the buffer on the graphics card, used in
turn. Writing to a buffer that the previous picture is still reading made Chrome wait about 2.5 ms per frame on Windows.

## Libraries considered

| Library                               | Decision                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------- |
| `postprocessing` 6.39                 | No: requires three.js below 0.188, the version used here                                    |
| N8AO 2.1                              | No: imports `postprocessing`                                                                |
| three.quarks                          | No: existing particles do the job in two draw calls                                         |
| three-mesh-bvh                        | No: rays are traced against collision brushes                                               |
| Tweakpane                             | No: the F2 panel already exists                                                             |
| glTF Transform, meshoptimizer         | Yes, only to build: the model goes from 15 MB to about 4 MB                                 |
| Blender as a Python module (`bpy`)    | Yes, only to build. No Blender MCP was available, and scripts can be reviewed and run again |
| KTX2 and Meshopt decoders of three.js | Yes: they come with three.js and are served by the game itself                              |

## Measures

Chrome on Windows, Intel Iris Xe (integrated graphics), 1858×903, on 2026-12-28. Median time to draw one picture, waiting
for the graphics card. Before the showcase: LOW 6 ms, MEDIUM 11 ms, HIGH 30 ms, in a window 6% taller.

| Viewpoint                     | LOW    | MEDIUM  | HIGH    |
| ----------------------------- | ------ | ------- | ------- |
| `ground-combat`               | 7.7 ms | 13.0 ms | 23.7 ms |
| `reactor-overview`            | 7.5 ms | 12.0 ms | 21.6 ms |
| `machinery-close-up`          | 7.2 ms | 11.8 ms | 20.1 ms |
| `lower-pit`                   | 6.4 ms | 10.9 ms | 18.8 ms |
| `upper-walkway`               | 7.3 ms | 12.3 ms | 21.1 ms |
| `teleporter-room`, older look | 5.4 ms | 7.2 ms  | 13.9 ms |
| Draw calls, `ground-combat`   | 191    | 232     | 243     |
| Triangles, `ground-combat`    | 162 k  | 185 k   | 185 k   |
| Texture memory, estimated     | 68 MB  | 133 MB  | 133 MB  |

One setting changed at a time from MEDIUM, in `ground-combat` (13.0 ms). Differences under 0.5 ms are within the noise.

| Change                | Time    | Change               | Time    |
| --------------------- | ------- | -------------------- | ------- |
| Render resolution 0.7 | 8.8 ms  | Bloom                | 13.5 ms |
| Moving shadows off    | 12.1 ms | Ambient occlusion    | 13.9 ms |
| Surface relief off    | 12.2 ms | Moving shadows 2048  | 14.2 ms |
| Low texture quality   | 12.8 ms | MSAA instead of FXAA | 16.4 ms |

Since then HIGH uses FXAA, and FOUNDRY and COOLING are modelled. Measured the same way on 2026-12-29, in 1858×903, with
other programs open:

| Viewpoint          | LOW     | MEDIUM  | HIGH    | Draw calls | Triangles |
| ------------------ | ------- | ------- | ------- | ---------- | --------- |
| `ground-combat`    | 10.8 ms | 16.9 ms | 21.6 ms | 283        | 319 k     |
| `reactor-overview` | 9.0 ms  | 15.0 ms | 16.1 ms | 207        | 293 k     |
| `foundry-hall`     | 8.4 ms  | 14.4 ms | 16.6 ms | 202        | 289 k     |
| `foundry-gallery`  | 9.3 ms  | 14.7 ms | 18.6 ms | 202        | 286 k     |
| `cooling-hall`     | 8.4 ms  | 13.6 ms | 16.3 ms | 159        | 251 k     |
| `cooling-gallery`  | 8.7 ms  | 14.5 ms | 17.0 ms | 210        | 294 k     |
| `cooling-stairs`   | 8.4 ms  | 14.8 ms | 17.8 ms | 186        | 289 k     |

LOW and MEDIUM are 1.5 to 4 ms slower in the reactor chamber than on the day before: part of it is the two rooms seen
through its doors, part is the state of the computer. On the same day, MSAA took HIGH from 19.3 to 28.9 ms in
`ground-combat`. Texture memory is now about 185 MB.

With TRANSFER modelled as well, later on the same day, in 1858×903:

| Viewpoint             | LOW     | MEDIUM  | HIGH    | HIGH without TRANSFER |
| --------------------- | ------- | ------- | ------- | --------------------- |
| `ground-combat`       | 9.8 ms  | 15.7 ms | 20.8 ms | 20.5 ms               |
| `reactor-overview`    | 9.8 ms  | 14.8 ms | 18.5 ms | 17.8 ms               |
| `foundry-hall`        |         |         | 20.7 ms | 19.3 ms               |
| `cooling-hall`        |         |         | 19.9 ms | 17.6 ms               |
| `transfer-hall`       | 9.7 ms  | 14.2 ms | 17.3 ms |                       |
| `transfer-containers` | 7.5 ms  | 12.8 ms | 16.2 ms |                       |
| `transfer-gantry`     | 7.9 ms  | 13.1 ms | 20.8 ms |                       |
| `transfer-east`       | 10.3 ms | 14.3 ms | 19.5 ms |                       |

The last column was measured in turn with the one before it. The same view varies by 3 to 4 ms between two sessions, so only
compare numbers of one session. Texture memory is about 190 MB.

Matches with seven bots, once every map was modelled, on the same computer in 1858×903. The player runs, turns and fires
without a stop for 12 to 15 seconds. HIGH with the adaptive resolution, which chose the share of the last column:

| Map         | Frames per second | Resolution |
| ----------- | ----------------- | ---------- |
| SECTOR 09   | 59.1              | 80%        |
| SILO 12     | 59.4              | 80%        |
| CISTERN 26  | 59.9              | 100%       |
| DRYDOCK 31  | 58.1              | 80%        |
| EXHAUST 88  | 58.9              | 90%        |
| CRUSHER 63  | 58.9              | 80%        |
| TERMINAL 47 | 55.6              | 80%        |

At full resolution, HIGH gave 54 to 59 there. TERMINAL 47 gives 59.3 in MEDIUM and 60 in LOW. The same version varied by up
to 10 frames per second within one evening, with the speed of the processor: only compare measures made in turn.

TERMINAL 47 before it was modelled, in a window of 1858×959: LOW 4.8 to 7.3 ms, MEDIUM 8.2 to 9.7 ms, HIGH 16.2 to
18.0 ms in `terminal-hall`, `terminal-vault`, `terminal-sump` and `terminal-platform`.

A first visit downloads 40 MB from the production web server: 16 MB of models and light for SECTOR 09, 10 MB of materials that the
other maps share, 12 MB of weapons and operators, 2 MB of code. Another map adds 5 to 13 MB. The production image
compresses models and code in advance (`scripts/precompress.ts`), the development server does not. 144 pictures per second need less than
6.9 ms: LOW is close to it on this integrated chip. No dedicated graphics card was measured.
