# Weapons

Values: [configuration/weapons.ts](../packages/shared/src/configuration/weapons.ts). Rules:
[combat/combat.ts](../packages/shared/src/combat/combat.ts).

## Built

| Weapon     | Type                | Damage       | Rate       | Ammunition (first / box / max) | Notes                                    |
| ---------- | ------------------- | ------------ | ---------- | ------------------------------ | ---------------------------------------- |
| RIVETER    | Hitscan, automatic  | 7            | 12/s       | 100 / 50 / 200                 | Starting weapon                          |
| DEMOLISHER | Projectile, 25 m/s  | 100 direct   | 0.8 s      | 10 / 5 / 25                    | 4.5 m splash, 35% damage to yourself     |
| LANCER     | Hitscan             | 90           | 1.4 s      | 8 / 4 / 20                     | Visible trail                            |
| BREACHER   | Hitscan, 12 pellets | 8 per pellet | 1 s        | 10 / 5 / 25                    | Close range, pattern 4.5° wide           |
| ARC-9      | Beam, 18 m          | 125/s        | Continuous | 100 / 50 / 200                 | 5 damage and one cell, 25 times a second |
| FOUNDRY    | Projectile, 48 m/s  | 18           | 10/s       | 50 / 30 / 150                  | 1.5 m splash                             |

- No weapon has random spread. The BREACHER pellets always leave in the same pattern.
- Splash damage and push fall in a straight line from full at the center to nothing at the edge. Cover blocks both.
- Changing weapon waits for the end of the current shot, then takes 0.3 to 0.4 s.
- An empty weapon clicks, then gives way to a loaded one.
- A newly found weapon is drawn at once, unless you are firing.
- Recoil only moves the weapon model, never the aim.

## Rocket jump

Measured standing still, looking straight down.

| Move          | Height | Health lost |
| ------------- | ------ | ----------- |
| Plain jump    | 1.3 m  | 0           |
| Fire only     | 4.1 m  | 35          |
| Jump and fire | 7.8 m  | 31          |
