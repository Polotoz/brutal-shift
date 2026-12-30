import { expect, test as base, type Page } from '@playwright/test'

/** Opens the game in the cheapest graphics mode. Returns the errors logged by the page. */
export async function openGame(page: Page, path = '/', nickname = 'OPERATOR'): Promise<string[]> {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  await page.addInitScript((name) => {
    if (localStorage.getItem('brutal-shift.settings')) return
    const cheapest = {
      preset: 'custom',
      renderScale: 0.5,
      antialiasing: 'off',
      bloom: false,
      ambientOcclusion: false,
      shadows: 'off',
      textureQuality: 'low',
      surfaceDetail: false,
      particles: 'low',
      fog: false,
      adaptiveResolution: false,
      nickname: name,
    }
    localStorage.setItem('brutal-shift.settings', JSON.stringify(cheapest))
  }, nickname)
  await page.goto(path)
  // 30 s alone without a GPU, but a second player loads while the first one and another test are drawn.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 120_000 })
  await waitForSmoothFrames(page)
  return problems
}

/** Fails any test during which the page logs an error. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const problems = await openGame(page)
    await use(page)
    expect(problems).toEqual([])
  },
})

/** Without a GPU the very first frames take seconds, the others up to half a second with two arenas. */
async function waitForSmoothFrames(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))
    let previous = await nextFrame()
    for (let smooth = 0; smooth < 5;) {
      const now = await nextFrame()
      smooth = now - previous < 1000 ? smooth + 1 : 0
      previous = now
    }
  })
}

/** Another map may have to be prepared first, which is slow without a GPU. */
export const expectRoom = (page: Page, text: string | RegExp) =>
  expect(page.locator('.hud-room')).toHaveText(text, { timeout: 90_000 })

export const speed = async (page: Page) => Number(await page.locator('.speed-value').textContent())
