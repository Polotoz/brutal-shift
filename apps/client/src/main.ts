import '@fontsource/big-shoulders-stencil/900.css'
import '@fontsource/big-shoulders/700.css'
import '@fontsource/big-shoulders/900.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/600.css'
import { createApp, toRaw } from 'vue'
import { Game } from './core/game.ts'
import { GRAPHICS_PRESETS, settings } from './settings/settings.ts'
import App from './ui/App.vue'
import { connectGame, showMenu, ui } from './ui/store.ts'
import './ui/style.css'

createApp(App).mount('#app')

try {
  const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!
  const hud = document.querySelector<HTMLElement>('#hud')!
  const game = new Game(canvas, hud, JSON.parse(JSON.stringify(settings)) as typeof settings)
  connectGame(game)
  // Console access for debugging and screenshots; never shipped.
  if (import.meta.env.DEV) Object.assign(window, { game })
  await game.load(settings.trainingMap)
  const parameters = new URLSearchParams(import.meta.env.DEV ? location.search : '')
  const view = parameters.get('view')
  if (view) {
    const { VIEWPOINTS } = await import('./debug/viewpoints.ts')
    if (!VIEWPOINTS[view]) throw new Error(`Unknown view. Views: ${Object.keys(VIEWPOINTS).join(', ')}`)
    const preset = parameters.get('preset')
    // Not through the stored settings, which belong to whoever uses this browser.
    const values =
      preset === 'low' || preset === 'medium' || preset === 'high' ? GRAPHICS_PRESETS[preset] : {}
    // Pictures are only comparable at the same size.
    game.applySettings({ ...toRaw(settings), ...values, adaptiveResolution: false })
    await game.inspect(VIEWPOINTS[view])
    document.body.dataset.view = view
    Object.assign(window, { inspect: (id: string) => game.inspect(VIEWPOINTS[id]!) })
  } else showMenu()
} catch (error) {
  console.error(error)
  ui.screen = 'error'
  ui.error = error instanceof Error ? error.message : String(error)
}
