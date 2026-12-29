/**
 * Captures every viewpoint of `apps/client/src/debug/viewpoints.ts` from the development server.
 * Usage: pnpm views [folder] [preset] [view...]. Pictures go to `captures/<folder>`.
 */
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { VIEWPOINTS } from '../apps/client/src/debug/viewpoints.ts'

const [folder = 'latest', preset = 'high', ...asked] = process.argv.slice(2)
const views = asked.length > 0 ? asked : Object.keys(VIEWPOINTS)
const directory = `captures/${folder}`
mkdirSync(directory, { recursive: true })

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })

/** One page for several views: loading it takes much longer than drawing. */
async function captureAll(names: string[]): Promise<void> {
  const page = await context.newPage()
  page.on('pageerror', (error) => console.error(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(message.text())
  })
  await page.goto(`http://localhost:5173/?view=${names[0]}&preset=${preset}`)
  await page.waitForSelector('body[data-view]', { state: 'attached', timeout: 120_000 })
  for (const name of names) {
    await page.evaluate(async (id) => {
      await (window as unknown as { inspect: (id: string) => Promise<void> }).inspect(id)
      // Two frames: the first one may still compile shaders.
      for (let i = 0; i < 2; i++) await new Promise((resolve) => requestAnimationFrame(resolve))
    }, name)
    const path = `${directory}/${name}.jpg`
    await page.screenshot({ path, type: 'jpeg', quality: 88, timeout: 120_000 })
    console.log(path)
  }
}

// Without a graphics card, each page keeps several processor cores busy.
const half = Math.ceil(views.length / 2)
const shares = [views.slice(0, half), views.slice(half)].filter((share) => share.length > 0)
await Promise.all(shares.map(captureAll))
await browser.close()
