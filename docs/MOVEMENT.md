# Movement

Every value is in [configuration/movement.ts](../packages/shared/src/configuration/movement.ts) and editable in game
with F2.

| Value              | Default | Effect                                                       |
| ------------------ | ------- | ------------------------------------------------------------ |
| groundSpeed        | 8.5     | Running speed, m/s                                           |
| groundAcceleration | 14      | How fast running speed is reached                            |
| groundFriction     | 6       | How fast extra speed is lost on the ground                   |
| stopSpeed          | 2.5     | Below this speed friction is constant, for crisp stops       |
| airAcceleration    | 1.5     | Strength of strafe jumping                                   |
| airControl         | 45      | Turning in the air with only forward or backward held, m/s²  |
| gravity            | 22      | m/s²                                                         |
| jumpVelocity       | 7.5     | m/s. Peak: 1.28 m, airtime: 0.68 s                           |
| lateJumpSeconds    | 0.08    | Time to jump after running off a ledge, s                    |
| rampLaunchSpeed    | 5       | Speed away from the ground that makes a runner take off, m/s |
| stepHeight         | 0.35    | Highest obstacle climbed without jumping, m                  |
| maxSlopeDegrees    | 46      | Steepest walkable slope                                      |

## Rules

- **Acceleration** only adds speed along the desired direction, up to `groundSpeed` measured by projection. In the
  air, aiming away from the velocity therefore keeps adding speed: that is strafe jumping. There is no speed cap.
- **Bunny hopping**: a jump on the landing tick skips friction entirely, so no speed is lost.
- **Early jumps**: a press up to 120 ms before landing is kept, and jumps on the landing tick. Only the keyboard and mouse
  side knows about it: the simulation receives a normal jump.
- **Late jumps**: a jump still works `lateJumpSeconds` after the ground is gone, while the player is not going up. It never
  adds a second jump, nor a jump on top of a pad or a blast.
- **Ramps**: running up adds vertical speed to the jump. A fast runner flies off crests, a slow one sticks to them.
- **Slopes** redirect velocity without changing its magnitude.
- **Air control** rotates velocity but never adds speed and never helps reversing.
- **Gravity** is applied half before and half after the move, so jump height does not depend on the tick rate.

## Collision

The player is a vertical capsule with a 1 cm skin. `slide` resolves up to five contacts per tick; two planes at once
leave only their crease. When a wall blocks the way, `moveWithSteps` retries from 0.35 m higher and keeps the better
result. The camera hides the vertical jump; the simulation does not.

The capsule bottom is round, so on edges its contact normal belongs to no real surface. `findSupport` looks at the
faces on both sides of the edge instead. This is what lets a player stand on a rim, run down stairs, and leave a ledge
horizontally.

Staircases render steps but collide as ramps. Real steps work too (tested), but ramps feel better at speed.
