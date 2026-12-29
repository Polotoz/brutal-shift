import { CISTERN_26 } from './cistern26.ts'
import { CRUSHER_63 } from './crusher63.ts'
import { DRYDOCK_31 } from './drydock31.ts'
import { EXHAUST_88 } from './exhaust88.ts'
import { SECTOR_09 } from './sector09.ts'
import { SILO_12 } from './silo12.ts'
import { TERMINAL_47 } from './terminal47.ts'
import type { MapDefinition } from './types.ts'

export const MAP_IDS = [
  'sector-09',
  'silo-12',
  'drydock-31',
  'terminal-47',
  'exhaust-88',
  'cistern-26',
  'crusher-63',
] as const
export type MapId = (typeof MAP_IDS)[number]

export const MAPS: Readonly<Record<MapId, MapDefinition>> = {
  'sector-09': SECTOR_09,
  'silo-12': SILO_12,
  'drydock-31': DRYDOCK_31,
  'terminal-47': TERMINAL_47,
  'exhaust-88': EXHAUST_88,
  'cistern-26': CISTERN_26,
  'crusher-63': CRUSHER_63,
}
