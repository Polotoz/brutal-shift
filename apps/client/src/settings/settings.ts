import {
  MAP_IDS,
  OPERATOR_IDS,
  parseMode,
  type MapId,
  type ModeId,
  type OperatorId,
} from '@brutal-shift/shared'
import { reactive, watch } from 'vue'

/** Every action a key can be bound to, with its name in the settings. */
export const ACTION_LABELS = {
  forward: 'Forward',
  backward: 'Backward',
  left: 'Left',
  right: 'Right',
  jump: 'Jump',
  fire: 'Fire',
  riveter: 'Riveter',
  demolisher: 'Demolisher',
  lancer: 'Lancer',
  breacher: 'Breacher',
  arc9: 'ARC-9',
  foundry: 'Foundry',
  report: 'Session report',
  respawn: 'Respawn',
} as const
export type Action = keyof typeof ACTION_LABELS
export const ACTIONS = Object.keys(ACTION_LABELS) as Action[]
export type GraphicsPreset = 'low' | 'medium' | 'high' | 'custom'

export interface Settings {
  nickname: string
  /** How the others see the player. The server chooses for `any`. */
  operator: OperatorId | 'any'
  /** Of the open matches to look for. */
  mode: ModeId
  /** Also the one behind the menu. */
  trainingMap: MapId
  preset: GraphicsPreset
  renderScale: number
  adaptiveResolution: boolean
  antialiasing: 'off' | 'fxaa' | 'msaa'
  bloom: boolean
  ambientOcclusion: boolean
  shadows: 'off' | 'low' | 'high'
  textureQuality: 'low' | 'high'
  surfaceDetail: boolean
  particles: 'low' | 'high'
  fog: boolean
  colorGrading: boolean
  brightness: number
  sensitivity: number
  invertY: boolean
  /** Vertical, in degrees. */
  fov: number
  /** KeyboardEvent.code values, or Mouse0..Mouse4. */
  bindings: Record<Action, string>
  autoBunnyHop: boolean
  viewBob: boolean
  landingDip: boolean
  strafeRoll: boolean
  deathFall: boolean
  steadyLights: boolean
  damageFlash: boolean
  showWeapon: boolean
  /** Vertical, in degrees. */
  weaponFov: number
  weaponBob: boolean
  weaponSway: boolean
  /** Training: every weapon, unlimited ammunition. */
  fullArsenal: boolean
  invulnerable: boolean
  masterVolume: number
  effectsVolume: number
  ambienceVolume: number
  announcerVolume: number
  showDamageNumbers: boolean
  showSpeedometer: boolean
  showFps: boolean
  crosshairColor: string
  crosshairSize: number
  crosshairGap: number
  crosshairThickness: number
  crosshairOpacity: number
  crosshairDot: boolean
}

/** What a preset decides. The rest is a matter of taste. */
export type GraphicsValues = Pick<
  Settings,
  | 'renderScale'
  | 'antialiasing'
  | 'bloom'
  | 'ambientOcclusion'
  | 'shadows'
  | 'textureQuality'
  | 'surfaceDetail'
  | 'particles'
>
export const GRAPHICS_PRESETS: Record<Exclude<GraphicsPreset, 'custom'>, GraphicsValues> = {
  low: {
    renderScale: 0.7,
    antialiasing: 'fxaa',
    bloom: false,
    ambientOcclusion: false,
    shadows: 'off',
    textureQuality: 'low',
    surfaceDetail: false,
    particles: 'low',
  },
  medium: {
    renderScale: 1,
    antialiasing: 'fxaa',
    bloom: false,
    ambientOcclusion: false,
    shadows: 'low',
    textureQuality: 'high',
    surfaceDetail: true,
    particles: 'high',
  },
  high: {
    renderScale: 1,
    // MSAA alone costs 10 ms per frame on integrated graphics. It remains a custom choice.
    antialiasing: 'fxaa',
    bloom: true,
    ambientOcclusion: true,
    shadows: 'high',
    textureQuality: 'high',
    surfaceDetail: true,
    particles: 'high',
  },
}

/** Values a text setting may take. */
export const CHOICES = {
  operator: ['any', ...OPERATOR_IDS],
  antialiasing: ['off', 'fxaa', 'msaa'],
  shadows: ['off', 'low', 'high'],
  textureQuality: ['low', 'high'],
  particles: ['low', 'high'],
} as const satisfies { [K in keyof Settings]?: readonly Settings[K][] }

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  nickname: 'OPERATOR',
  operator: 'any',
  mode: 'ffa',
  trainingMap: 'sector-09',
  preset: 'medium',
  ...GRAPHICS_PRESETS.medium,
  adaptiveResolution: true,
  fog: true,
  colorGrading: true,
  brightness: 1,
  sensitivity: 2.5,
  invertY: false,
  fov: 85,
  bindings: {
    forward: 'KeyW',
    backward: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    jump: 'Space',
    fire: 'Mouse0',
    riveter: 'Digit1',
    demolisher: 'Digit2',
    lancer: 'Digit3',
    breacher: 'Digit4',
    arc9: 'Digit5',
    foundry: 'Digit6',
    report: 'Tab',
    respawn: 'KeyR',
  },
  autoBunnyHop: true,
  viewBob: false,
  landingDip: true,
  strafeRoll: false,
  deathFall: true,
  steadyLights: false,
  damageFlash: true,
  showWeapon: true,
  weaponFov: 60,
  weaponBob: true,
  weaponSway: true,
  fullArsenal: false,
  invulnerable: false,
  masterVolume: 0.7,
  effectsVolume: 1,
  ambienceVolume: 0.6,
  announcerVolume: 0.8,
  showDamageNumbers: true,
  showSpeedometer: true,
  showFps: false,
  crosshairColor: '#e7b52a',
  crosshairSize: 7,
  crosshairGap: 4,
  crosshairThickness: 2,
  crosshairOpacity: 0.9,
  crosshairDot: false,
}

type NumericKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings]

/** [min, max, step], enforced both by the sliders and when loading stored values. */
export const SETTING_RANGES: Record<NumericKey, readonly [number, number, number]> = {
  renderScale: [0.5, 2, 0.05],
  brightness: [0.7, 1.6, 0.05],
  sensitivity: [0.1, 12, 0.05],
  fov: [60, 110, 1],
  weaponFov: [40, 90, 1],
  masterVolume: [0, 1, 0.05],
  effectsVolume: [0, 1, 0.05],
  ambienceVolume: [0, 1, 0.05],
  announcerVolume: [0, 1, 0.05],
  crosshairSize: [0, 24, 1],
  crosshairGap: [0, 16, 1],
  crosshairThickness: [1, 6, 1],
  crosshairOpacity: [0.1, 1, 0.05],
}

const STORAGE_KEY = 'brutal-shift.settings'

/** Keeps only stored values that have the expected type and range. */
export function sanitizeSettings(stored: unknown): Settings {
  const result = structuredClone(DEFAULT_SETTINGS) as Settings
  if (typeof stored !== 'object' || stored === null) return result
  const source = stored as Record<string, unknown>
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const value = source[key]
    if (typeof value === 'object' || typeof value !== typeof DEFAULT_SETTINGS[key]) continue
    if (typeof value === 'number') {
      const [min, max] = SETTING_RANGES[key as NumericKey]
      if (Number.isFinite(value)) Object.assign(result, { [key]: Math.min(max, Math.max(min, value)) })
    } else {
      Object.assign(result, { [key]: value })
    }
  }
  if (result.preset !== 'custom' && !(result.preset in GRAPHICS_PRESETS))
    result.preset = DEFAULT_SETTINGS.preset
  for (const key of Object.keys(CHOICES) as (keyof typeof CHOICES)[]) {
    if (!(CHOICES[key] as readonly string[]).includes(result[key]))
      Object.assign(result, { [key]: DEFAULT_SETTINGS[key] })
  }
  // Presets evolve: whoever chose one gets its current content.
  if (result.preset !== 'custom') Object.assign(result, GRAPHICS_PRESETS[result.preset])
  if (!/^#[0-9a-f]{6}$/i.test(result.crosshairColor)) result.crosshairColor = DEFAULT_SETTINGS.crosshairColor
  result.nickname = result.nickname.slice(0, 16)
  result.mode = parseMode(result.mode) ?? DEFAULT_SETTINGS.mode
  if (!MAP_IDS.includes(result.trainingMap)) result.trainingMap = DEFAULT_SETTINGS.trainingMap
  const bindings = source.bindings
  if (typeof bindings === 'object' && bindings !== null) {
    for (const action of ACTIONS) {
      const code = (bindings as Record<string, unknown>)[action]
      if (typeof code === 'string' && code !== '') result.bindings[action] = code
    }
  }
  return result
}

function load(): Settings {
  const text = localStorage.getItem(STORAGE_KEY)
  if (text === null) return sanitizeSettings(null)
  try {
    return sanitizeSettings(JSON.parse(text))
  } catch (error) {
    console.warn('Stored settings are corrupted, using defaults.', error)
    return sanitizeSettings(null)
  }
}

/** Reactive for the menus. The game loop reads a plain snapshot, see Game.applySettings. */
export const settings = reactive(load())

watch(settings, () => localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)))

export function resetSettings(): void {
  // Those are not in the settings menu.
  const { nickname, operator, mode, trainingMap } = settings
  Object.assign(settings, structuredClone(DEFAULT_SETTINGS), { nickname, operator, mode, trainingMap })
}

export function applyPreset(preset: GraphicsPreset): void {
  settings.preset = preset
  if (preset !== 'custom') Object.assign(settings, GRAPHICS_PRESETS[preset])
}
