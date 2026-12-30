import { beforeAll, describe, expect, it, vi } from 'vitest'

// The module reads the stored settings as soon as it is loaded.
type SettingsModule = typeof import('../src/settings/settings.ts')
let module: SettingsModule
beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
  module = await import('../src/settings/settings.ts')
})

describe('graphics settings', () => {
  it('gives the current content of a preset to settings stored by an older version', () => {
    const old = { preset: 'high', renderScale: 1, bloom: true, surfaceDetail: true }
    expect(module.sanitizeSettings(old)).toMatchObject(module.GRAPHICS_PRESETS.high)
  })

  it('keeps custom choices, and replaces the ones that do not exist', () => {
    const stored = { preset: 'custom', shadows: 'high', antialiasing: 'ultra', particles: 3, brightness: 9 }
    expect(module.sanitizeSettings(stored)).toMatchObject({
      preset: 'custom',
      shadows: 'high',
      antialiasing: 'fxaa',
      particles: 'high',
      brightness: 1.6,
    })
  })

  it('forgets an operator that does not exist', () => {
    expect(module.sanitizeSettings({ operator: 'diver' }).operator).toBe('diver')
    expect(module.sanitizeSettings({ operator: 'plumber' }).operator).toBe('any')
  })

  it('has presets and defaults that survive being stored', () => {
    for (const preset of ['low', 'medium', 'high'] as const) {
      const settings = { ...module.DEFAULT_SETTINGS, preset, ...module.GRAPHICS_PRESETS[preset] }
      expect(module.sanitizeSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings)
    }
  })
})
