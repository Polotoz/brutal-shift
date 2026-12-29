# Map design

| Map                         | Size, floors         | Made for                               | In one sentence                                          |
| --------------------------- | -------------------- | -------------------------------------- | -------------------------------------------------------- |
| [SECTOR 09](#sector-09)     | 60 × 75 m, 3 and pit | Everyone for themselves                | Five halls around a reactor                              |
| [SILO 12](#silo-12)         | 40 × 40 m, 4         | Duel                                   | A rocket in its shaft, and corridors around it           |
| [DRYDOCK 31](#drydock-31)   | 92 × 52 m, 3         | Teams                                  | Two bases on each side of a submarine cut in two         |
| [TERMINAL 47](#terminal-47) | 104 × 48 m, 3        | Flags, teams                           | Two vaults on each side of a train hall                  |
| [EXHAUST 88](#exhaust-88)   | 64 × 64 m, 5         | Free for all, one-hit and rocket modes | Platforms hung in a ventilation shaft, above its turbine |
| [CISTERN 26](#cistern-26)   | 40 m across, 3       | Duels                                  | Round drained reservoir around a pump                    |
| [CRUSHER 63](#crusher-63)   | 92 × 56 m, 4         | Flags, teams                           | Ore plant with a base in two opposite corners            |

All of them are original. They share materials, colors and lettering, and the tools of `MapBuilder`.

## SECTOR 09

Source: [maps/sector09.ts](../packages/shared/src/maps/sector09.ts). 60 × 75 m, three levels, -Z is north.

```
              TRANSFER  (north, freight hall, teleporter gate, gantry)
   COOLING    REACTOR   FOUNDRY
   (west)     (center)  (east)
              UPPER DECK (south, widest hall)
        MAINTENANCE under the center, THE PIT in the middle of it
```

| Area        | Level       | Identity                             | Role                                             |
| ----------- | ----------- | ------------------------------------ | ------------------------------------------------ |
| REACTOR     | y 0 and 6   | Orange core, cold ceiling, concrete  | Hub. Ring walkway, two bridges, collar           |
| FOUNDRY     | y 0 and 6   | Furnace glow, rust                   | Stairs to the gallery, lift shaft, broken bridge |
| COOLING     | y 0 and 6   | Cold blue, tanks                     | Long ramp up, stairs down                        |
| TRANSFER    | y 0 and 6   | Containers, white light              | Teleporter, gantry, shaft exit                   |
| UPPER DECK  | y 0 and 6   | Open floor, red light below the deck | 60 m strafe runs, longest sightlines             |
| MAINTENANCE | y -5        | Low ceilings, pipes                  | Close quarters, three exits                      |
| THE PIT     | below y -10 | Red glow                             | Kills                                            |

### Flow

- Two loops: the outer halls on the main floor, and the walkways at y 6. The center crosses both.
- Between the TRANSFER gantry and FOUNDRY, the bridge is broken: 4.6 m to jump, only possible with speed. A test
  checks that a running jump crosses it and that running without jumping does not.
- Jump pads: MAINTENANCE to FOUNDRY, MAINTENANCE to the TRANSFER gantry, REACTOR floor to the collar.
- Teleporter: TRANSFER to the UPPER DECK.
- A careful drop from the REACTOR edge lands on the MAINTENANCE ledge around the pit. A careless one does not.

### Items

- One weapon at each end: DEMOLISHER on the UPPER DECK, LANCER on the TRANSFER gantry, BREACHER
  in COOLING, FOUNDRY in the hall of the same name (upper level), ARC-9 in the open at the foot of the REACTOR. A
  second DEMOLISHER in MAINTENANCE.
- Ammunition never lies next to its weapon.
- The strongest items are exposed or deep: OVERCHARGE on the reactor collar, HEAVY ARMOR in MAINTENANCE.
- Lines of small items mark the bridges and the FOUNDRY gallery.

### Details that help finding one's way

- Each hall has its own wall: tiles in COOLING, corrugated sheet in FOUNDRY, bare concrete elsewhere.
- Rotating red beacons mark dangers, screens and desks mark the control posts, painted signs name the exits.
- Thirteen machines are heard from where they stand: the core, the fans, the furnace, steam leaks, the gate.

## SILO 12

Source: [maps/silo12.ts](../packages/shared/src/maps/silo12.ts). The same after half a turn, except items, pads and gate.

| Area               | Level     | Identity                   | Role                                               |
| ------------------ | --------- | -------------------------- | -------------------------------------------------- |
| FLAME TRENCH       | y -4      | Orange, low                | Under the rocket. OVERCHARGE, two ramps and a pad  |
| SILO               | y 0 and 5 | Tiled rocket, cold ceiling | Hub. Balcony all around                            |
| NORTH, SOUTH STORE | y 0 and 5 | Pillars, containers        | Weapons, light armor, gate in the south            |
| WEST, EAST SHAFT   | y 0 and 5 | Tall, large fans           | Stairs, ramps to the trench                        |
| GANTRY             | y 10      | Open, seen from everywhere | HEAVY ARMOR around the rocket, LANCER in the north |

- The two strongest items are 14 m apart in height: holding both means running between them.
- The GANTRY is reached by two stairs, a pad and the gate. Everyone sees who takes it. Leaving it is a jump away.
- The walls of the silo have openings at different places on each floor, to avoid long lines of sight through it.

## DRYDOCK 31

Source: [maps/drydock31.ts](../packages/shared/src/maps/drydock31.ts). The same after half a turn: no side is better.

| Area                       | Level     | Identity                    | Role                                                  |
| -------------------------- | --------- | --------------------------- | ----------------------------------------------------- |
| FURNACE YARD, COOLANT YARD | y 0 and 6 | Orange west, cold blue east | Bases. Three doors below, three openings above        |
| NORTH QUAY, SOUTH QUAY     | y 0 and 6 | Containers, long walkways   | Main way across, strafe runs                          |
| THE DOCK                   | y -6      | Dark, glowing cut           | Hidden way. HEAVY ARMOR between both halves           |
| THE HULL                   | y 1.6     | Submarine                   | Shortest way, exposed. A running jump crosses the cut |
| CRANE BRIDGE               | y 6       | Yellow beams                | Links both walkways. OVERCHARGE in the middle         |

- Each base has a pad from the dock to its walkway, and a gate to the quay in front of the other base.
- Both strongest items are in the exact middle, one above the other: teams must choose or split.
- Colors tell the side everywhere: FURNACE is orange, COOLANT is blue, like the players.

## TERMINAL 47

Source: [maps/terminal47.ts](../packages/shared/src/maps/terminal47.ts). The same after half a turn. One flag on a
pedestal in each vault.

| Area                         | Level     | Identity                    | Role                                                  |
| ---------------------------- | --------- | --------------------------- | ----------------------------------------------------- |
| FURNACE VAULT, COOLANT VAULT | y 0 and 5 | Orange west, cold blue east | Bases, one flag each. FOUNDRY above it                |
| TRAIN HALL                   | y 0       | Two trains, white light     | Shortest way, exposed. DEMOLISHER on each side        |
| NORTH, SOUTH GALLERY         | y 5       | Long and straight           | Fast way, long sightlines. LANCER                     |
| SIGNAL BRIDGE                | y 5       | Red signals                 | Links both galleries above the hall. OVERCHARGE       |
| THE SUMP                     | y -5      | Dark, red pulse             | Hole in the middle of the hall. HEAVY ARMOR           |
| NORTH, SOUTH TUNNEL          | y -5      | Low, pipes                  | Hidden way from each vault to the SUMP, only one each |

- Three ways to each flag: through the hall, along a gallery, or below. A carrier always has a choice.
- Two pads leave the SUMP, one toward each side, and two reach the SIGNAL BRIDGE from the hall.
- As in DRYDOCK 31, both strongest items are in the exact middle, one above the other.
- No pit and no teleporter: a flag never falls out of reach nor crosses the map at once.

## EXHAUST 88

Source: [maps/exhaust88.ts](../packages/shared/src/maps/exhaust88.ts). The same after half a turn, except the two strongest
items. The only map where the void is everywhere: falling below y -11 kills.

| Area                   | Level     | Identity                 | Role                                                        |
| ---------------------- | --------- | ------------------------ | ----------------------------------------------------------- |
| HUB                    | y 0 and 6 | Ring around the duct     | Crossed by every short way. Four bridges below, two above   |
| WEST DOCK, EAST DOCK   | y 0 and 6 | Amber, room behind walls | DEMOLISHER, BREACHER, stairs to the upper bridge            |
| NORTH POST, SOUTH POST | y 3 and 9 | Cold blue, screens       | LANCER on the roof, pads to the roof and to the CROWN       |
| CATWALKS               | y 0 and 3 | Along the walls          | Outer loop, broken in two corners: a pad or a jump at speed |
| CROWN                  | y 12      | Red, seen from anywhere  | OVERCHARGE. Two pads up, a long fall down                   |
| LOWER RING             | y -6      | Hung over the turbine    | HEAVY ARMOR. Reached by dropping, left by two pads          |

- Both strongest items are on the same axis, eighteen meters apart: one is a climb, the other a dive.
- Nobody stands on the CROWN without being seen from both posts.

## CISTERN 26

Source: [maps/cistern26.ts](../packages/shared/src/maps/cistern26.ts). The same after half a turn, except items. Every wall
is a circle cut in 24 sectors, so that nobody sees further than the bend of a gallery.

| Area          | Level | Identity               | Role                                                      |
| ------------- | ----- | ---------------------- | --------------------------------------------------------- |
| BASIN         | y -4  | Tiles, water-green     | HEAVY ARMOR and ARC-9. Two ramps, two pads to the BALCONY |
| RESERVOIR     | y 0   | Open ring              | Six doors to the GALLERY                                  |
| PUMP          | y 5   | Platform in the middle | OVERCHARGE. Two bridges, no cover                         |
| BALCONY       | y 5   | Grating around it all  | Eight windows to the UPPER GALLERY                        |
| GALLERY       | y 0   | Amber and white        | DEMOLISHER in the south, BREACHER in the north, filters   |
| UPPER GALLERY | y 5   | Green ceiling          | LANCER, FOUNDRY, light armor. Two stairs                  |

- Doors and windows are never above each other: each floor has its own angles.
- The PUMP looks down on the BASIN: whoever takes one of the strongest items hears the other one being taken.

## CRUSHER 63

Source: [maps/crusher63.ts](../packages/shared/src/maps/crusher63.ts). The same after half a turn. One flag in each base.
Without any pit nor teleporter, like TERMINAL 47.

| Area                       | Level     | Identity                         | Role                                                      |
| -------------------------- | --------- | -------------------------------- | --------------------------------------------------------- |
| FURNACE BASE, COOLANT BASE | y 4       | Orange southwest, blue northeast | Flag under a roof. Ramp, stairs, and the gallery          |
| WEST YARD, EAST YARD       | y 0       | Containers, heaps of ore         | DEMOLISHER, ARC-9, BREACHER, walls that cut the view      |
| THE CRUSHER                | y 0 and 7 | Yellow machine, red inside       | A way through, and one above by the conveyors. OVERCHARGE |
| THE TRENCH                 | y -4      | Dark, red pulse                  | HEAVY ARMOR under the machine, two ramps                  |
| NORTH, SOUTH GALLERY       | y 7       | Long and straight                | LANCER. From a base to the yard in front of the other one |

- Bases in opposite corners make every run diagonal: a carrier chooses between the yard, the machine, and a gallery.
- Each gallery starts in one base and ends near the other: the fast way in is not the fast way out.

## Editing

1. Change the file of the map. A new one must be added to `maps/index.ts`, and to a mode in `configuration/match.ts`.
   A map with `flags` can host CAPTURE THE FLAG.
   `MapBuilder` has helpers for walls with doors, rings, pipes, fixtures and text.
2. `decor` and `decorative` brushes are never solid. Everything else is, and must be convex.
3. Run `pnpm bake` (lightmap and bot paths, about a minute, only for maps that need it), then `pnpm test`: spawns, jump pads, items,
   targets, the menu camera and random walks are checked in every map. In SECTOR 09, run `pnpm room` as well: its reactor
   chamber, FOUNDRY, COOLING and TRANSFER are models, see [VISUAL_PIPELINE.md](VISUAL_PIPELINE.md).

Items, targets, effects and ambient sounds are plain lists. They are not part of the lightmap: no need to bake after moving
them. The tests check that each one stands on a floor, away from walls, along its whole path for moving targets.
