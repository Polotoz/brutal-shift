# Decisions

## 1. Exact capsule sweeps instead of Rapier shape casts

The specification asks for Rapier shape casting. Measured on a flat box with Rapier 0.21, contact normals were tilted by
up to 3° on a 10 m floor, 9° on 60 m and 23° on 200 m (32-bit iterative solver). A tilted floor normal steals speed at
random, which is unacceptable here. All colliders being convex, the sweep has a closed-form solution
(`physics/sweptHull.ts`), tested against its own distance field. Rapier remains for ray queries, and for projectiles
and lag compensation later.

## 2. Lightmap baked offline

69 static lights with shadows would be impossible in real time on integrated GPUs. The baker is a plain Node.js script
(about 45 s on 8 threads, 2 MB PNG). Cost: `pnpm bake` after each geometry change, enforced by a test.

## 3. Map geometry rounded to 0.1 mm

Node.js and Chrome disagreed on the last bit of `Math.sin`, which moved one chart by a texel and shifted the whole
lightmap atlas. Rounding makes every engine produce the same layout, and a fingerprint detects any remaining mismatch.

## 4. Node.js provisioned by pnpm

`devEngines.runtime` pins Node.js 26 LTS for this project without touching the system version.

## 5. TypeScript 6.0 rather than 7

typescript-eslint supports TypeScript below 6.1 at this date.

## 6. Colyseus not installed yet

The server only needs a status endpoint until M4. Installing it now would be unused code.

## 7. MEDIUM graphics by default

On an Intel Iris Xe at 1858×959, a frame costs about 13 ms in MEDIUM and 30 ms in HIGH in the widest view, almost all of it bloom and its
multisampled buffers.

## 8. Targets are not solid

Players walk through training targets. They only exist to be shot, and real opponents will arrive with M4.

## 9. Sounds are synthesized

No audio file to license or download. 27 effects and 11 loops are computed while loading, in under a second.
Browsers only allow playing them after a user action, hence the start at the first click on TRAINING.

## 10. Rocket jumps push from a point above the center

An explosion pushes away from a point 0.3 m above the middle of the body, so blasts lift more than they shove.
`knockback` (13.5 m/s) was chosen so that jumping and firing down reaches the upper floors, 6 m up.

## 11. Developer console in every build

It is available in TRAINING, also in production: there is nobody to cheat against. It does not exist in multiplayer rooms,
where the server decides anyway.

## 12. The ARC-9 discharges 25 times a second

Damage on each of the 120 ticks would mean fractions of health and 120 events a second. 5 damage every 1/25 s gives the
specified 125 damage per second with whole numbers. The beam is drawn continuously between two discharges.

## 13. New weapons on keys 4 to 6

RIVETER, DEMOLISHER and LANCER keep the keys learned in M2. All keys can be changed in the settings.

## 14. Colyseus for rooms, our own prediction

Colyseus handles rooms, state differences and reconnection. Its own prediction is not used: ours replays the 120 Hz
simulation, limits commands to real time, and is tested without a network.

## 15. Players pass through each other

Blocking them would make prediction wrong exactly where it matters most.

## 16. Sweeps ignore contacts under a very small angle

Joints between aligned blocks have normals tilted by about 0.0000005. A player sliding along the wall hit them again
and again without moving. A direction within 0.00001 of a touched surface now counts as sliding along it.
Comparing client and server revealed it: rounding a position to 32 bits was enough to pass or not.

## 17. Projectiles advance with the commands of their owner

On the server, a projectile moves when its owner's commands run, not with the server clock. The client therefore
predicts its own explosions exactly, and blast jumps feel the same in a room as in training. In exchange, the projectiles
of a player with a bad connection move irregularly.

## 18. The favor goes to the shooter, for 300 ms

Instant weapons hit what the shooter saw. Without it, everyone would have to aim ahead by an amount that depends on
their connection. The limit keeps very late players from hitting people long gone from view.

## 19. Falling costs a frag, unless someone pushed

An accident is worth -1 frag. If an opponent hit the victim during the last 5 s, that opponent gets the frag instead.
An assist needs 25 damage during the last 10 s. Score: 100 per frag, 50 per assist; only frags decide the winner.

## 20. Modes are data

Four modes differ by a few values in `MODES`, not by classes. A mode that needs its own logic, like Capture the Flag, will
be the time to add more structure.

## 21. Players may choose the rules, never of an open match

Private rooms accept rules checked by the server. Open matches always follow the usual ones, so that PLAY has no surprise
and players are not scattered among rooms with different settings.

## 22. Shots go through teammates

Players already pass through each other (decision 15). Blocking shots without hurting would let a teammate ruin an aim.

## 23. One address for the site and the game in production

Caddy serves the client and passes room traffic to the game server, which has no public port. No cross-origin setting to
get wrong, one certificate, and the server can trust the address of visitors.

## 24. The mouse is captured before the room is open

Safari only accepts a capture right after a click, while finding a room and loading its map takes longer. The capture is
therefore requested first, and given back if the room cannot be opened.

## 25. Bots use a graph made by the real simulation

Usual navigation meshes describe where one can stand, not what this movement can do: falls, jumps, ramps, jump pads.
Trying every step offline with the simulation itself gives exact links, and nothing to keep in line by hand.
A route covers every starting point at once, so eleven bots going to the same item share one computation.

## 26. Statistics stay in the browser

Without accounts there is nobody to attach them to on a server, and a database would exist only for them. The server
still does the counting, so the numbers are right; but whoever edits their browser data can change their own career.
Rankings between players will need accounts (decision 36).

## 27. A room may have a model, its collisions never change

Drawing and collisions used to be the same boxes. A modelled room replaces only what is drawn, inside volumes named by
the map: the server, the bots, the movement and every test keep working on the same brushes. The price is that both must
be kept in line by hand, which a fingerprint checked by a test reminds.

## 28. Models are written in Python, not drawn by hand

No Blender MCP was available. A script gives exact dimensions taken from the map, can be reviewed and run again, and
still leaves a `.blend` file to look at. Blender runs in a container, so nothing has to be installed on the computer.

## 29. Own effects instead of a post-processing library

`postprocessing` and N8AO do not support the installed version of three.js, and three.js no longer ships ambient
occlusion. The replacement is one file with the few passes the game needs, on 32-bit color targets. On the reference
computer it made HIGH faster than before, with ambient occlusion in addition.

## 30. The texture decoder has its own security policy

The decoder needs `unsafe-eval`. Allowing it for the page would weaken the protection of everything else, so the decoder
is a separate file, run by a worker whose policy allows that and nothing else: no page, no network.

## 31. Mutators change values, not code

A mutator is a different movement or arsenal, computed from the rules by both the server and the prediction. Bots keep
their paths, baked with the usual movement: under MOON GRAVITY or DOUBLE SPEED they still get around, less elegantly.
A third of the usual gravity instead of a sixth: jumps would last four seconds.

## 32. Flags live beside the match

`Flags` only knows who touches what. `ArenaGame` turns a capture into a score, and `Match` keeps ranking sides without
knowing where points come from. Players come back after 3 s at the earliest in this mode: they return next to the flag
they defend, and with the usual delay simulated matches between bots ended 0 to 0.

## 33. Spectators receive the public state only

They get what everyone gets: snapshots, effects, kills. Health, ammunition and exact movement stay private. A spectator
sits beside the room, never in one of its twelve seats.

## 34. Replays record what the server told, not the commands

Playing commands again would need the very same version of the game and the same last bits of `Math.sin` everywhere.
A recording of snapshots is larger (a full match with twelve players took 425 KB) but plays in any browser, with the
same code as spectators. Files come from anyone, so everything in them is checked before use.

## 35. The LAN party is a script, not a mode of the server

`pnpm lan` puts the client and the game server behind one address, as production does. The game server stays on the
host itself, so that addresses are limited and nothing new is exposed.

## 36. SQLite inside the game server

Accounts are the first feature that must outlive the process. SQLite comes with Node.js: no other service, no
dependency, one file to back up. Passwords use scrypt, from Node.js as well. The HTTP interface is separate from the
rooms, so a dedicated service can replace it. Only open matches count, since a private room proves nothing.

## 37. Weapons are modelled in code and baked

The first weapons were a few boxes built at startup. The new ones are Python files run by Blender, like the reactor
chamber: they can be reviewed, rebuilt and changed without a modelling program. All surfaces of a weapon end up in one set
of three textures, so a weapon in hand costs two or three draw calls whatever its number of parts.

The weapon in hand is not in the lightmap. It takes the color of the baked light on the floor below the player, read from
the picture that the map already uses: it turns orange near the reactor without any additional lamp.
