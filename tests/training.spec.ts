import { expect, type Page } from '@playwright/test'
import { speed, test } from './game.ts'

async function startTraining(page: Page): Promise<void> {
  await page.getByRole('button', { name: /TRAINING/ }).click()
  await expect(page.locator('#hud')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id)).toBe('viewport')
}

const row = (page: Page, label: string) =>
  page.locator('.panel-row', { hasText: label }).locator('.panel-value')

test('the menu shows the live arena and only offers what exists', async ({ page }) => {
  await expect(page.getByRole('button', { name: /TRAINING/ })).toBeEnabled()
  await expect(page.getByRole('button', { name: /CREATE ROOM/ })).toBeEnabled()
  await expect(page.getByRole('button', { name: /^PLAY/ })).toBeEnabled()
  await expect(page.getByText('SERVER ONLINE')).toBeVisible()
  // A flat image compresses to almost nothing: this proves the arena is actually drawn.
  await page.locator('.menu').evaluate((menu) => (menu.style.visibility = 'hidden'))
  expect((await page.screenshot()).length).toBeGreaterThan(60_000)
})

test('running, looking and bunny hopping work with physical keys', async ({ page }) => {
  await startTraining(page)
  await expect(page.locator('.hud-area')).toHaveText('UPPER DECK')
  await expect(row(page, 'GROUNDED')).toHaveText('YES')
  // KeyW is the key labeled Z on an AZERTY keyboard.
  await page.keyboard.down('KeyW')
  await expect.poll(() => speed(page)).toBeGreaterThan(7.5)
  await page.keyboard.down('Space')
  await expect.poll(async () => Number(await row(page, 'JUMPS').textContent())).toBeGreaterThan(1)
  await page.keyboard.up('Space')
  await page.keyboard.up('KeyW')
  await expect.poll(() => speed(page)).toBe(0)
})

test('falling into the pit kills, then the player returns to the same place', async ({ page }) => {
  await startTraining(page)
  // Second spawn point: next to the reactor, facing the pit.
  await page.keyboard.press('KeyR')
  await expect(page.locator('.hud-area')).toHaveText('REACTOR')
  await page.keyboard.down('KeyW')
  await expect(page.locator('.death-cause')).toHaveText('LOST IN THE PIT', { timeout: 20_000 })
  await expect(page.locator('.death')).toBeVisible()
  await page.keyboard.up('KeyW')
  await expect(page.locator('.combat-feed')).toContainText('THE PIT')
  // Nobody presses anything: the return is automatic.
  await expect(page.locator('.death')).toBeHidden({ timeout: 20_000 })
  await expect(page.locator('.hud-area')).toHaveText('REACTOR')
  await expect(page.locator('.vital-health .vital-value')).toHaveText('100')
})

test('shooting, finding a weapon and blasting off', async ({ page }) => {
  await startTraining(page)
  const ammo = page.locator('.ammo-value')
  await expect(ammo).toHaveText('100')
  // Shorter than a frame: it must still count.
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(async () => Number(await ammo.textContent())).toBeLessThan(100)

  // The DEMOLISHER lies right in front of the first spawn point.
  await page.keyboard.down('KeyW')
  await expect(page.locator('.item-feed')).toHaveText('DEMOLISHER', { timeout: 20_000 })
  await page.keyboard.up('KeyW')
  await expect(page.locator('.weapon-name')).toHaveText('DEMOLISHER')
  await expect(ammo).toHaveText('10')
  await page.keyboard.press('Digit1')
  await expect(page.locator('.weapon-name')).toHaveText('RIVETER')
  await page.mouse.wheel(0, 120)
  await expect(page.locator('.weapon-name')).toHaveText('DEMOLISHER')
  // Let the weapon be drawn: a click during that time does nothing.
  await page.waitForTimeout(1500)

  // Straight down. Automated browsers disagree on what a captured mouse reports for a real gesture.
  await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementY: 3900 })))
  await page.mouse.down()
  await page.mouse.up()
  await expect
    .poll(async () => Number(await page.locator('.vital-health .vital-value').textContent()))
    .toBeLessThan(80)
  await expect(ammo).toHaveText('9')
})

test('training options give every weapon', async ({ page }) => {
  await page.getByRole('button', { name: /SETTINGS/ }).click()
  await page.getByRole('button', { name: 'GAMEPLAY', exact: true }).click()
  await page.getByLabel(/every weapon/).check()
  await page.getByRole('button', { name: 'CLOSE' }).click()
  await startTraining(page)
  for (const [key, name] of [
    ['Digit3', 'LANCER'],
    ['Digit4', 'BREACHER'],
    ['Digit5', 'ARC-9'],
    ['Digit6', 'FOUNDRY'],
  ] as const) {
    await page.keyboard.press(key)
    await expect(page.locator('.weapon-name')).toHaveText(name)
  }
  await expect(page.locator('.ammo-value')).toHaveText('∞')

  // What was fired shows in the report, only while its key is held.
  await page.waitForTimeout(1000)
  await page.mouse.down()
  const fired = page.locator('.report-weapon', { hasText: 'FOUNDRY' }).locator('+ .report-cell')
  await page.keyboard.down('Tab')
  await expect(page.locator('.report:not(.scoreboard)')).toBeVisible()
  await expect.poll(async () => Number(await fired.textContent())).toBeGreaterThan(1)
  await page.mouse.up()
  await page.keyboard.up('Tab')
  await expect(page.locator('.report:not(.scoreboard)')).toBeHidden()
})

test('the developer console runs commands without moving the player', async ({ page }) => {
  await startTraining(page)
  await page.keyboard.press('Backquote')
  const command = page.getByLabel('Command')
  const log = page.getByRole('log')
  await expect(command).toBeFocused()
  const run = async (line: string) => {
    await page.keyboard.type(line)
    await page.keyboard.press('Enter')
  }

  await run('teleport 8 0 8')
  await expect(log).toContainText('moved')
  await expect(page.locator('.hud-area')).toHaveText('REACTOR')
  // The mouse is still captured: clicking must neither fire nor leave the command line.
  await page.mouse.down()
  await page.mouse.up()
  await expect(command).toBeFocused()
  await expect(page.locator('.ammo-value')).toHaveText('100')

  await run('set gravity 9999')
  await expect(log).toContainText('gravity goes from')
  await run('nonsense')
  await expect(log).toContainText('unknown command: nonsense')
  for (const view of ['colliders', 'triggers', 'spawns']) await run(`show${view}`)
  await expect(log).toContainText('spawns ON')
  await run('give all')
  await expect(page.locator('.ammo-value')).toHaveText('200')
  await run('kill')
  await expect(page.locator('.death-cause')).toHaveText('TERMINATED')

  await page.keyboard.press('Backquote')
  await expect(command).toBeHidden()
  await expect(page.locator('.death')).toBeHidden({ timeout: 20_000 })
  await page.keyboard.down('KeyW')
  await expect.poll(() => speed(page)).toBeGreaterThan(5)
  await page.keyboard.up('KeyW')
})

test('pausing, tuning and leaving', async ({ page }) => {
  await startTraining(page)
  await page.evaluate(() => document.exitPointerLock())
  await expect(page.getByRole('heading', { name: 'HOLD' })).toBeVisible()
  await page.getByRole('button', { name: /MOVEMENT TUNING/ }).click()
  await page.getByLabel('Ground speed, exact value').fill('15')
  await page.getByLabel('Ground speed, exact value').press('Enter')
  await page.getByRole('heading', { name: 'TUNING' }).click()
  await page.keyboard.down('KeyS')
  await expect.poll(() => speed(page)).toBeGreaterThan(10)
  await page.keyboard.up('KeyS')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'MAIN MENU' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('#hud')).toBeHidden()
})

test('settings and nickname survive a reload', async ({ page }) => {
  await page.getByLabel('OPERATOR NAME').fill('KRONOS')
  await page.getByRole('button', { name: 'DIVER' }).click()
  await page.getByRole('button', { name: /SETTINGS/ }).click()
  await page.getByLabel('Vertical field of view, exact value').fill('100')
  await page.getByLabel('Vertical field of view, exact value').press('Enter')
  await page.getByRole('button', { name: 'CONTROLS', exact: true }).click()
  await page.getByRole('button', { name: 'SPACE' }).click()
  await page.keyboard.press('KeyE')
  await page.reload()
  await expect(page.getByLabel('OPERATOR NAME')).toHaveValue('KRONOS', { timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'DIVER' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /SETTINGS/ }).click()
  await expect(page.getByLabel('Vertical field of view, exact value')).toHaveValue('100')
  await page.getByRole('button', { name: 'CONTROLS', exact: true }).click()
  await expect(page.getByRole('button', { name: 'E', exact: true })).toBeVisible()
})

test('a refused mouse capture pauses a properly started game', async ({ page }) => {
  await page.evaluate(() => {
    HTMLElement.prototype.requestPointerLock = () => Promise.reject(new DOMException('no', 'SecurityError'))
  })
  await page.getByRole('button', { name: /TRAINING/ }).click()
  await expect(page.getByText('did not capture the mouse')).toBeVisible()
  await expect(page.locator('.hud-area')).toHaveText('UPPER DECK')
})

test('every map can be chosen for the training, and is remembered', async ({ page }) => {
  for (const name of ['SILO 12', 'DRYDOCK 31']) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.getByText(`LIVE FEED / ${name}`)).toBeVisible()
    await expect(page.getByRole('button', { name: /^TRAINING/ })).toBeEnabled({ timeout: 30_000 })
  }
  await startTraining(page)
  await expect(page.locator('.hud-area')).toHaveText('FURNACE YARD')
  await page.keyboard.down('KeyW')
  await expect.poll(() => speed(page)).toBeGreaterThan(5)
  await page.keyboard.up('KeyW')
  await page.reload()
  await expect(page.getByText('LIVE FEED / DRYDOCK 31')).toBeVisible({ timeout: 30_000 })
})

test('F3 shows diagnostics', async ({ page }) => {
  await startTraining(page)
  await page.keyboard.press('F3')
  await expect(page.locator('.debug-body')).toContainText(/DRAW CALLS\s+\d+[\s\S]*POSITION\s+-?\d/)
  await page.keyboard.press('F4')
  await expect(page.locator('.training')).toBeHidden()
})
