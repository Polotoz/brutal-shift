import { WEAPON_IDS, type MapId, type Vec3Tuple, type WeaponId } from '@brutal-shift/shared'

/** Fixed camera to compare the graphics from one version to the next. */
export interface Viewpoint {
  map: MapId
  position: Vec3Tuple
  target: Vec3Tuple
  /** Feet of motionless opponents, to judge how well they stand out. */
  players?: Vec3Tuple[]
  /** Weapon in hand. */
  weapon?: WeaponId
}

/** `?view=<id>` shows one of them, in development only. `pnpm views` captures them all. */
export const VIEWPOINTS: Readonly<Record<string, Viewpoint>> = {
  'reactor-overview': { map: 'sector-09', position: [9.6, 9, 15.4], target: [-1.2, 3.8, -1.5] },
  'ground-combat': {
    map: 'sector-09',
    position: [-10.2, 1.6, 13.2],
    target: [3, 2.8, -3],
    players: [
      [-11.4, 0, 6.4],
      [-4.4, 0, 9.4],
      [5.2, 0, -10.6],
      [-8.6, 6, 0.4],
    ],
  },
  'upper-walkway': {
    map: 'sector-09',
    position: [14.6, 7.6, 13.6],
    target: [11.4, 6.4, -8],
    players: [[14.4, 6, -4]],
  },
  'maintenance-corridor': {
    map: 'sector-09',
    position: [12.8, -3.4, 12.6],
    target: [-6, -3.7, 9.4],
    players: [[-2, -5, 10.8]],
  },
  'machinery-close-up': { map: 'sector-09', position: [5.6, 7.6, 2.6], target: [0, 7.6, -1.2] },
  'jump-pad': { map: 'sector-09', position: [3.4, 1.6, 16.4], target: [-0.6, 2.4, 8] },
  'teleporter-room': { map: 'sector-09', position: [-18.6, 1.6, -27.4], target: [-25.4, 1.9, -34.4] },
  'lower-pit': { map: 'sector-09', position: [5, -3.4, 6.2], target: [-1.6, -9.5, -2] },
  'pit-look-up': { map: 'sector-09', position: [-6.6, -3.4, 6.6], target: [1.6, 4.4, -2.4] },
  'foundry-hall': { map: 'sector-09', position: [24.4, 1.6, -14.6], target: [21, 2.4, 2] },
  'foundry-furnace': { map: 'sector-09', position: [24.6, 1.6, -0.6], target: [20.2, 1.9, 2.6] },
  'foundry-stairs': { map: 'sector-09', position: [22.3, 1.6, 17], target: [21.8, 4.2, 0] },
  'foundry-gallery': { map: 'sector-09', position: [28.4, 7.6, -12.6], target: [21, 6.6, 8] },
  'cooling-hall': { map: 'sector-09', position: [-22.4, 1.6, -15.6], target: [-24.6, 2.6, 2] },
  'cooling-tanks': { map: 'sector-09', position: [-24.8, 1.6, 1.8], target: [-20, 2.2, -4] },
  'cooling-gallery': { map: 'sector-09', position: [-27.6, 7.6, 15], target: [-22, 5.6, -6] },
  'cooling-stairs': { map: 'sector-09', position: [-25.2, 1.6, 15.6], target: [-24.6, 2.2, 0] },
  'transfer-hall': { map: 'sector-09', position: [-26, 1.6, -22], target: [2, 3, -31] },
  'transfer-containers': { map: 'sector-09', position: [2.8, 1.6, -21.4], target: [12, 2.8, -31] },
  'transfer-bridge': { map: 'sector-09', position: [13, 7.6, -31.8], target: [24, 5.6, -31.6] },
  'transfer-gantry': { map: 'sector-09', position: [-12, 7.6, -23], target: [2, 5, -31] },
  'transfer-east': { map: 'sector-09', position: [27, 7.6, -22], target: [8, 3, -31] },
  'deck-ground': { map: 'sector-09', position: [-27.6, 1.6, 23], target: [4, 2.6, 31] },
  'deck-under': { map: 'sector-09', position: [12.4, 1.6, 24.4], target: [-8, 2.2, 33] },
  'deck-stairs': { map: 'sector-09', position: [27.6, 1.6, 30], target: [8, 4.4, 33] },
  'deck-top': { map: 'sector-09', position: [-12.6, 7.6, 36], target: [10, 7.4, 26] },
  'deck-gallery': { map: 'sector-09', position: [27.4, 7.6, 21.6], target: [-4, 6.6, 31] },
  'silo-floor': {
    map: 'silo-12',
    position: [8.2, 1.6, 7],
    target: [-1, 4.6, -1],
    players: [[-5, 0, 7]],
  },
  'silo-gantry': { map: 'silo-12', position: [-8.1, 6.6, 4.9], target: [2, 6, -2] },
  'silo-store': { map: 'silo-12', position: [-14.1, 1.6, 14.9], target: [4, 2, 12] },
  'silo-trench': { map: 'silo-12', position: [11.8, -1.8, 0], target: [0, -1, 0] },
  'drydock-quay': {
    map: 'drydock-31',
    position: [-21.8, 1.6, 14],
    target: [4, 1.6, 0],
    players: [[-12, 0, 12]],
  },
  'drydock-dock': { map: 'drydock-31', position: [24, -4.4, 5.4], target: [-4, -2, 0] },
  'drydock-yard': { map: 'drydock-31', position: [-36, 1.6, 16], target: [-38, 2.6, -8] },
  'drydock-bridge': { map: 'drydock-31', position: [0, 7.6, 12], target: [-8, 1, -4] },
  'terminal-hall': {
    map: 'terminal-47',
    position: [-27, 7.4, 13.4],
    target: [2, 1, -5],
    players: [
      [-13, 0, 0.6],
      [-8, 0, -9],
      [0, 5, 3],
    ],
  },
  'terminal-vault': { map: 'terminal-47', position: [-33.4, 2, -9], target: [-47, 3.4, 1] },
  'terminal-vault-east': { map: 'terminal-47', position: [34, 6.8, 10.6], target: [47, 2, -3] },
  'terminal-sump': { map: 'terminal-47', position: [1, -3.4, 14.6], target: [-1, -2.6, -6] },
  'terminal-tunnel': { map: 'terminal-47', position: [-12, -3.4, 18.6], target: [-40, -2.6, 18] },
  'terminal-bridge': { map: 'terminal-47', position: [0.6, 6.6, -14], target: [-0.6, 5.6, 6] },
  'terminal-platform': { map: 'terminal-47', position: [27, 1.6, 13.6], target: [-8, 2.2, 9] },
  'exhaust-overview': {
    map: 'exhaust-88',
    position: [-20, 7.6, 8],
    target: [2, 1.5, -5],
    players: [
      [-6.6, 0, -1],
      [-12, 6, 0],
    ],
  },
  'exhaust-ring': { map: 'exhaust-88', position: [-8.6, -4.4, 6.4], target: [6, -4, -8] },
  'exhaust-post': { map: 'exhaust-88', position: [0, 1.6, -5], target: [0, 5, -24] },
  'exhaust-dock': { map: 'exhaust-88', position: [-17.4, 1.6, 11], target: [-24, 2.6, -4] },
  'exhaust-crown': { map: 'exhaust-88', position: [-3.7, 13.6, 2], target: [-13, -8, 7] },
  'cistern-basin': {
    map: 'cistern-26',
    position: [-6.4, -2.4, 6],
    target: [3, 0.6, -5],
    players: [[7.6, 0, -8]],
  },
  'cistern-balcony': {
    map: 'cistern-26',
    position: [-9.2, 6.6, 8.2],
    target: [4, 3.4, -4],
    players: [[1, 5, 3]],
  },
  'cistern-gallery': { map: 'cistern-26', position: [8.4, 1.6, 15], target: [-6, 1.8, 16.6] },
  'cistern-upper': { map: 'cistern-26', position: [15, 6.6, 9.4], target: [17.5, 5.4, -6] },
  'crusher-hall': {
    map: 'crusher-63',
    position: [-27, 8.6, -10],
    target: [0, 2.4, 1],
    players: [
      [-15, 0, -5],
      [-14, 0, 5],
    ],
  },
  'crusher-base': { map: 'crusher-63', position: [-26, 5.4, 12], target: [-42, 5.2, 21] },
  'crusher-base-east': { map: 'crusher-63', position: [24, 1.6, -9], target: [40, 5, -21] },
  'crusher-trench': { map: 'crusher-63', position: [-12.5, -0.6, 1.6], target: [4, -2.2, -1] },
  'crusher-gallery': { map: 'crusher-63', position: [-25, 8.6, 25], target: [4, 5.6, 8] },
  'crusher-passage': { map: 'crusher-63', position: [-14, 1.6, -4.4], target: [4, 2, 1.4] },
  // Each weapon in hand, in front of the reactor.
  ...Object.fromEntries(
    WEAPON_IDS.map((weapon) => [
      `weapon-${weapon}`,
      { map: 'sector-09', position: [-10.2, 1.6, 13.2], target: [3, 2.8, -3], weapon } satisfies Viewpoint,
    ]),
  ),
}
