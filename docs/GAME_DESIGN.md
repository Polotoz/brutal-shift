# Game design

Open a URL, enter a name, play. No install, no pay-to-win, and an account only for whoever wants one.

Priorities, in order: movement, frame times, combat, network consistency, map readability, audio, visuals, features.

- Skill comes from movement, aim, timing and map knowledge.
- No sprint, stamina, aim-down-sights, reload, loadouts or health regeneration.
- No random spread on precision weapons.
- Camera effects are optional; only the landing dip is on by default.

## Modes

Built: TRAINING (solo, unlimited, targets, respawn with R, live tuning, session report, developer console,
optional full arsenal and invulnerability) and seven modes in rooms.
Values: [configuration/match.ts](../packages/shared/src/configuration/match.ts).

| Mode             | Players | Ends after           | Particular                                      | Open matches in                                |
| ---------------- | ------- | -------------------- | ----------------------------------------------- | ---------------------------------------------- |
| FREE FOR ALL     | 2 to 12 | 10 min or 30 frags   |                                                 | SECTOR 09, EXHAUST 88, DRYDOCK 31              |
| DUEL             | 2       | 10 min               | No frag limit: controlling items is the point   | SILO 12, CISTERN 26, SECTOR 09                 |
| TEAM DEATHMATCH  | 2 to 12 | 10 min or 50 frags   | FURNACE against COOLANT, frags of the team      | DRYDOCK 31, CRUSHER 63, TERMINAL 47, SECTOR 09 |
| INSTAGIB         | 2 to 12 | 10 min or 30 frags   | LANCER only, one hit, no items, return in 1 s   | All                                            |
| CAPTURE THE FLAG | 2 to 12 | 10 min or 5 captures | Two teams, two flags, return after 3 s          | TERMINAL 47, CRUSHER 63                        |
| GUN GAME         | 2 to 12 | 10 min or 18 frags   | One weapon at a time, the next one at each frag | All                                            |
| ROCKET ARENA     | 2 to 12 | 10 min or 30 frags   | DEMOLISHER only, one's own blasts do not hurt   | All                                            |

The creator of a private room chooses the mode, any map, the number of players, friendly fire in teams, and the shortest
time before coming back (0.3 to 3 s). Bots can fill it, see [BOTS.md](BOTS.md).

### Common rules

- PLAY joins any open match of the chosen mode, or opens one in a random map. CREATE ROOM opens a private one.
- With two players, the match starts after 5 s: scores, items and players start afresh. Fighting before that is free.
- When the first place is shared at the end, the next frag decides (overtime).
- Results stay 12 s without fighting, then the next match begins.
- When only one player remains, the match stops.
- A fall or one's own explosion costs a frag. A fall within 5 s of a hit counts for the opponent who hit.
- An assist rewards 25 damage or more during the 10 s before the death. Score: 100 per frag, 50 per assist.

### Capture the flag

- Walk on the flag of the other team to take it. Bring it to your own flag, which must be at home, to score.
- The carrier drops it by dying or leaving. Walk on your own flag to send it home, otherwise it goes back after 25 s.
- Both flags are visible through walls. Captures decide the winner, and in overtime the next one does.

### Gun game

RIVETER, BREACHER, ARC-9, FOUNDRY, DEMOLISHER, LANCER, three times. Ammunition is unlimited, health and armor lie in
their usual places. Losing a frag gives the previous weapon back.

### Mutators

The creator of a private room may add any of them to any mode. Open matches never have any.

| Mutator      | Effect                                             |
| ------------ | -------------------------------------------------- |
| MOON GRAVITY | 30% of the usual gravity, for players              |
| DOUBLE SPEED | Twice the speed on the ground, and more from jumps |
| ENDLESS AMMO | Every weapon found never runs out                  |

### Teams

- Newcomers join the smallest team, then the losing one. Between two matches, whoever came last changes sides until both
  teams have the same size. Nobody changes during a match.
- Shots go through teammates. With friendly fire they hurt, and killing one costs a frag to the player and the team.
- The match needs someone in both teams.

## Statistics

At the end of a match the server sends each person a report: result, rank, frags, deaths, assists, time, and shots, hits,
damage and frags by weapon. The browser adds it to the career shown in STATISTICS, with the last 30 matches.
Clearing the browser data erases it. Matches left before the end do not count.

The last ten matches can also be watched again from there, or saved as a file for somebody else.

A server may keep optional accounts, with rankings of open matches: see [ACCOUNTS.md](ACCOUNTS.md).

## Spectators

WATCH, next to JOIN ROOM, shows a room without playing: click for the next player, Space to fly freely. A room accepts
six of them besides its players.

## Survival

Values: [configuration/combat.ts](../packages/shared/src/configuration/combat.ts).

- 100 starting health. No regeneration, and health above 100 does not decay.
- Armor up to 200 absorbs 66% of damage while there is some left.
- After dying, fire or jump returns after 0.5 s at the earliest. Without either, the return is automatic after 3 s.
- The player returns with 100 health and the RIVETER only. In training, at the same spawn point;
  in a match, at a random one among those far from the opponents.

| Item          | Effect                     | Comes back after |
| ------------- | -------------------------- | ---------------- |
| Small health  | +5, up to 200              | 20 s             |
| Medium health | +25, up to 100             | 25 s             |
| Large health  | +50, up to 100             | 35 s             |
| Overcharge    | +100, up to 200            | 60 s             |
| Armor shard   | +5                         | 20 s             |
| Light armor   | +50                        | 25 s             |
| Heavy armor   | +100                       | 40 s             |
| Weapon        | The weapon with ammunition | 5 s              |
| Ammunition    | For one weapon             | 20 to 25 s       |

An item that would be wasted stays in place.
