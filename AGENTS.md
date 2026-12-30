# Instructions for AI development sessions

Read [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) before changing code.

- Talk to the project owner in French. Code, comments, commits and documentation are in English.
- Movement feel comes first, then frame times, then everything else.
- `packages/shared` is the simulation. It must never import the DOM, Vue or Three.js: the server runs it too.
- Never use Vue reactivity in the frame loop. `Game` receives plain copies of the settings.
- Gameplay values live in `packages/shared/src/configuration`, maps in `packages/shared/src/maps`.
- After changing map geometry, lights or movement values, run `pnpm bake` (lightmaps and bot paths). Tests fail if you forget.
- The maps have modelled rooms: after changing the geometry, lights or decals of one, also run `pnpm room 32 <room...>`, see
  [docs/VISUAL_PIPELINE.md](docs/VISUAL_PIPELINE.md). Models never change collisions. Weapons: `pnpm weapons`.
- After any visual change, look at `pnpm views` captures. Measure frame times on a real graphics card.
- Round trigonometric results in map geometry (`quantize`): engines disagree on the last bits.
- Do not use Rapier shape casts for the player, see [docs/DECISIONS.md](docs/DECISIONS.md).
- Before finishing: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, then look at the game in a browser.
- Report what was tested and what was not. Update `PROJECT_STATUS.md` and `CHANGELOG.md` with each milestone.
- Do not start a milestone before the owner has validated the previous one. Do not push without being asked.
