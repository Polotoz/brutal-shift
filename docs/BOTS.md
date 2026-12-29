# Bots

Bots fill private rooms: CREATE ROOM asks how many and how skilled. Open matches (PLAY) never have any.

## Rules they follow

A bot is a player like any other. It only produces commands (keys, view, weapon, fire), sent through the same queue as
those of people. Its body, weapons, damage, items and scores come from the same simulation, with the same limits.
It never reads what a person could not know: opponents are noticed within its field of view and in line of sight,
remembered for 5 s, or guessed when they hurt it.

A bot leaves its seat when somebody arrives, starting with the least useful one of the largest team, and comes back
when somebody leaves. The scoreboard shows BOT instead of the ping.

## Skill

Values: [configuration/bots.ts](../packages/shared/src/configuration/bots.ts).

|                              | EASY  | NORMAL | HARD   |
| ---------------------------- | ----- | ------ | ------ |
| Reaction                     | 0.7 s | 0.4 s  | 0.22 s |
| Typical aiming error         | 7°    | 3.5°   | 1.6°   |
| Aims ahead with projectiles  | no    | yes    | yes    |
| Comes back for items in time | no    | no     | yes    |
| Strafe jumps                 | no    | no     | yes    |

## How they work

| File (`apps/server/src/bots`) | Role                                                                    |
| ----------------------------- | ----------------------------------------------------------------------- |
| `navigation.ts`               | Graph of the places of a map, routes, straight lines without any danger |
| `bot.ts`                      | One bot: senses, target, weapon, goal, path, dodging, aim, fire         |
| `squad.ts`                    | The bots of a room: how many, which team, who leaves                    |

`scripts/bake-navigation.ts` builds the graph with the real simulation. From the spawn points and items, it walks, falls
and jumps toward every neighbor one meter away, and keeps what works. Falls must also survive an approach at an angle.
Jump pads and teleporters are links too. Result: `apps/server/navigation/<map>.json`, 2100 to 7500 places.
`pnpm bake` rebuilds the outdated ones, and a test fails if you forget.

Routes prefer places with floor all around. During a fight the eyes are on the target and the keys only know eight
directions: a bot therefore brakes as soon as its momentum leads into the void.

A route is computed once for each destination, in less than a millisecond, for every starting point, and kept.
A bot takes about 0.3 to 0.4% of a processor core. The server accepts 100 bots in all its rooms.

## Known limits

- No rocket jumps and no use of the broken bridge other than by the usual jump.
- Little teamwork: in CAPTURE THE FLAG some guard, the others fetch, and the carrier runs home. In other modes each bot
  plays for itself without shooting its side on purpose.
- Their paths suppose the usual movement: with MOON GRAVITY or DOUBLE SPEED they get around less well.
- HARD is strong up close. The levels were compared with each other, not yet with people.
