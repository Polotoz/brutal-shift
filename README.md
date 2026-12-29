# BRUTAL//SHIFT

Fast, skill-based arena FPS running in desktop browsers. Current state: seven maps, six weapons, solo
training, seven modes for 2 to 12 players, bots, spectators, replays and optional accounts (milestones M0 to M7). See [docs/ROADMAP.md](docs/ROADMAP.md).

## Run it

Requires [pnpm](https://pnpm.io) 12. The right Node.js version is downloaded by pnpm for this project only.

```bash
pnpm install
pnpm dev
```

Open http://localhost:5173. The game server listens on http://localhost:2567.

With Docker instead (stop `pnpm dev` first, both use the same ports): `docker compose up --build`. On Windows, enable
WSL integration for your distribution in Docker Desktop. After adding a dependency, build again.

Optional environment variables: `PORT` and `HOST` for the server (defaults 2567 and 127.0.0.1), `DATABASE` for the
file of its [accounts](docs/ACCOUNTS.md) (none by default), `VITE_SERVER_URL` for the
client, see [apps/client/.env.example](apps/client/.env.example).

On Windows, keep the repository inside the WSL2 file system: file watching is unreliable under `/mnt/c`.

## Play together

1. CREATE ROOM, then Escape and COPY INVITE LINK.
2. Open the link in a second window and press JOIN ROOM. Or type the code in the menu.

The match starts by itself with two players. PLAY joins any open match instead.

Choose the mode next to PLAY: FREE FOR ALL, DUEL, TEAM DEATHMATCH, INSTAGIB, CAPTURE THE FLAG, GUN GAME or ROCKET ARENA.
CREATE ROOM also asks for the map, the rules and mutators. The map next to TRAINING is the one behind the menu.

Alone? CREATE ROOM, then choose how many bots and how skilled. They give their place to people who join.
STATISTICS keeps your finished matches and the replays of the last ten, in this browser only.

WATCH, next to JOIN ROOM, shows a room without playing. RANKINGS holds an optional account. On a local network without
the Internet, `pnpm lan`: see [LAN party](docs/LAN_PARTY.md).

Keep both windows visible: browsers pause hidden ones. By default the servers only answer to this computer.
To feel a bad connection, see [docs/NETWORKING.md](docs/NETWORKING.md).

## Controls

Keys are physical positions, so the defaults are ZQSD on AZERTY and WASD on QWERTY.

| Key               | Action                          |
| ----------------- | ------------------------------- |
| Z Q S D / W A S D | Move                            |
| Space             | Jump, hold to bunny hop         |
| Mouse             | Look                            |
| Left mouse button | Fire                            |
| 1 2 3             | RIVETER, DEMOLISHER, LANCER     |
| 4 5 6             | BREACHER, ARC-9, FOUNDRY        |
| Mouse wheel       | Previous or next weapon         |
| Tab (hold)        | Scoreboard, or session report   |
| R                 | Go to the next spawn point      |
| Escape            | Pause                           |
| F2                | Movement tuning panel           |
| F3                | Diagnostics                     |
| F4                | Movement training data (on/off) |
| ² or `            | Developer console               |

To strafe jump: hold jump, hold forward and one side key, and turn the mouse smoothly toward that side.

To rocket jump: take the DEMOLISHER, look at your feet, then jump and fire at the same time. It costs about 30 health.
Settings > Gameplay has two training options: every weapon with unlimited ammunition, and no damage taken.

After dying, fire or jump to return at once. Otherwise it happens after three seconds.

## Developer console

The key above Tab opens it during training. Type `help` for the list. Tab completes a command, the arrows recall the
previous ones.

| Command                                       | Effect                                                          |
| --------------------------------------------- | --------------------------------------------------------------- |
| `noclip`, `god`, `infiniteammo`, `give all`   | Fly through walls, no damage, no ammunition limit, full arsenal |
| `teleport x y z`                              | Moves to a position. Without numbers, prints the current one    |
| `set name value`                              | Changes a movement value. Without arguments, lists them         |
| `showcolliders`, `showtriggers`, `showspawns` | Outlines what the simulation uses                               |
| `stats`, `showfps`                            | Diagnostics, frame rate                                         |
| `respawn`, `kill`, `restart`, `reloadmap`     | Next spawn point, die, new session, reload the page             |

## Commands

| Command              | Purpose                                                         |
| -------------------- | --------------------------------------------------------------- |
| `pnpm dev`           | Client and server with live reload                              |
| `pnpm dev:client`    | Client only                                                     |
| `pnpm dev:server`    | Server only                                                     |
| `pnpm dev:network`   | Bad connection in front of the local server                     |
| `pnpm lan`           | Hosts the game for a local network, without the Internet        |
| `pnpm test`          | Simulation, collision, map and network tests                    |
| `pnpm test:e2e`      | Browser tests on the production build, in Chromium              |
| `pnpm test:browsers` | The same tests in Firefox and WebKit                            |
| `pnpm lint`          | ESLint and Prettier                                             |
| `pnpm typecheck`     | TypeScript in every package                                     |
| `pnpm build`         | Production build of the client in `apps/client/dist`            |
| `pnpm bake`          | Rebuilds outdated lightmaps and bot paths, after changing a map |
| `pnpm room`          | Rebuilds the modelled rooms of a map, after `pnpm bake`         |
| `pnpm weapons`       | Rebuilds the weapon models with Blender                         |
| `pnpm views`         | Captures fixed viewpoints into `captures/`                      |
| `pnpm format`        | Formats every file                                              |

The first `pnpm test:e2e` needs `pnpm exec playwright install chromium`. Firefox and WebKit are installed the same way;
WebKit also needs system libraries (`sudo pnpm exec playwright install-deps webkit`). Without them, test the
production version (see [Deployment](docs/DEPLOYMENT.md)) from the container that Playwright provides:

```bash
docker run --rm --init --ipc=host --network container:brutal-shift-production-web-1 -v "$PWD":/work:ro -w /work -e BASE_URL=http://localhost mcr.microsoft.com/playwright:v1.66.1-noble xvfb-run -a node node_modules/@playwright/test/cli.js test --project=webkit --workers=1 --output=/tmp/results
```

## Tuning movement

Press F2 in game. Changes apply immediately and are kept in the browser. "Copy JSON" exports the full
configuration, ready to paste into
[packages/shared/src/configuration/movement.ts](packages/shared/src/configuration/movement.ts).

## Tuning weapons and items

Weapon values are in [configuration/weapons.ts](packages/shared/src/configuration/weapons.ts), health, armor and items in
[configuration/combat.ts](packages/shared/src/configuration/combat.ts). Changes apply when the page reloads.

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Movement](docs/MOVEMENT.md) · [Map design](docs/MAP_DESIGN.md) ·
[Art direction](docs/ART_DIRECTION.md) · [Game design](docs/GAME_DESIGN.md) · [Weapons](docs/WEAPONS.md) ·
[Bots](docs/BOTS.md) · [Accounts](docs/ACCOUNTS.md) · [LAN party](docs/LAN_PARTY.md) · [Networking](docs/NETWORKING.md) · [Deployment](docs/DEPLOYMENT.md) · [Decisions](docs/DECISIONS.md) · [Status](docs/PROJECT_STATUS.md) ·
[Roadmap](docs/ROADMAP.md) · [Changelog](docs/CHANGELOG.md) · [Asset licenses](docs/ASSET_LICENSES.md)
