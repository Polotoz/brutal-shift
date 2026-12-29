# Visual pipeline

How the modelled rooms of SECTOR 09 (reactor chamber, FOUNDRY, COOLING, TRANSFER) and the weapons are made and drawn. The reactor
chamber is the quality reference for the rest of the game: every other room still uses the older generated look.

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

After changing a shape or a surface: `pnpm weapons [name...]`, with the names of the weapons, `hands`, `foreman`, `diver` or
`lampman`.
`SIZE=1024 SAMPLES=4 pnpm weapons riveter` is a quick draft. Everything takes about half an hour on eight cores.

Each model has three parts at most: `body`, `slide` which moves when firing, and `glow` whose color says which weapon it is.
`-far` files have about a seventh of the triangles, for pickups and for other players, and share the same textures.
Nothing comes from a third party, and none of them copies a real weapon.

Color is 2048 pixels wide, relief and roughness 1024: at full size, relief alone was 12 MB of a 20 MB download. All of it
is now 11 MB, plus 5 MB for the operators, and the menu waits for it.

## Operators

Other players look like one of three operators, chosen by their seat: they only differ by the helmet, the back and the cloth.
They are made like the weapons, with `body` in its own colors, `slide` in the color of the player and `glow` for the lamps.
Both hands wrap the same grip and support as the gloves of the player, so every weapon fits.

The model holds 15 bones and no animation. `operatorPose.ts` works out each frame: feet go back with the ground and come
ahead through the air in the direction of the run, knees absorb landings, elbows bend so that hands stay on the weapon.
Each operator is about 14,000 triangles in three draws, plus the weapon and the name. In HIGH on an Intel Iris Xe, three
of them in view of the reactor cost 0.6 ms, eleven at once 5 ms. Posing eleven takes 0.1 ms of processor.

## Materials

Physically based, from CC0 scans ([ASSET_LICENSES.md](ASSET_LICENSES.md)). Each one has a color map (sRGB), a normal map
and one packed map (occlusion, roughness, metalness), at real scale: `tile` in `materials.json` is its size in meters.
Averages are brought to a known brightness so that all materials answer alike to the light.
KTX2 stays compressed in the memory of the graphics card: UASTC for relief, the smaller ETC1S for the rest. The decoder
writes functions as it runs, which the security policy of the site forbids. It is therefore alone in a worker with its
own address and policy (`textureLoader.ts`, `deploy/Caddyfile`). Browser tests use the policies of production.

The shader adds large stains read from the enlarged texture itself, which hides repetitions; wet patches on the floor;
and reflections corrected for the shape of the room and faded in dark corners.

## Several rooms

Each room has its own lightmap, its own reflections and its own meshes, and shares its textures with the others. Rooms meet
in the middle of the walls between them, and each one only draws its half of a door frame. `hall.py` turns the boxes of a hall into panels, slabs, pillars and alcoves by
itself; the file of each room only adds what is unique to it. The room of the player is drawn first, since it hides most
of the others. Hiding the rooms behind closed walls was measured too: about 1 ms, not worth the code.

## Light

Baked by Cycles with six bounces, from lamps placed where the model shows one, then denoised. A small constant keeps the
darkest corner readable. The lightmap uses the same scale as the ones of `pnpm bake`.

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

TERMINAL 47, measured the same way in a window of 1858×959: LOW 4.8 to 7.3 ms, MEDIUM 8.2 to 9.7 ms, HIGH 16.2 to
18.0 ms in `terminal-hall`, `terminal-vault`, `terminal-sump` and `terminal-platform`.

The reactor chamber downloads about 24 MB: 18 MB of materials, 6 MB of model and light. FOUNDRY adds 3.6 MB, COOLING
2.6 MB, the tiles 1.1 MB, and
TRANSFER 4.1 MB. 144 pictures per second need less than
6.9 ms: LOW is close to it on this integrated chip. No dedicated graphics card was measured.
