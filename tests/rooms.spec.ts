import { expect } from '@playwright/test'
import { expectRoom, openGame, speed, test } from './game.ts'

test('two players meet with an invitation, see each other and part', async ({ page: host, browser }) => {
  // Two arenas drawn at once without a GPU.
  test.slow()
  await host.getByRole('button', { name: /CREATE ROOM/ }).click()
  // SECTOR 09 twice at once is too slow without a GPU.
  await host.getByRole('dialog').getByRole('button', { name: 'SILO 12' }).click()
  await host.getByRole('button', { name: 'OPEN THE ROOM' }).click()
  const status = host.locator('.hud-room')
  await expectRoom(host, /ROOM [A-Z2-9]{5} \/ 1 PLAYER \//)
  const code = /ROOM (\w+)/.exec((await status.textContent())!)![1]!
  await expect(host.locator('.match-time')).toHaveText('WAITING FOR PLAYERS')
  // No development tool in a room.
  await host.keyboard.press('Backquote')
  await host.keyboard.press('F2')
  await expect(host.getByLabel('Command')).toBeHidden()
  await expect(host.getByRole('heading', { name: 'TUNING' })).toBeHidden()

  const context = await browser.newContext()
  const guest = await context.newPage()
  const problems = await openGame(guest, `/#${code}`, 'VULCAN')
  await expect(guest.getByLabel('Room code')).toHaveValue(code)
  await guest.getByRole('button', { name: 'JOIN ROOM' }).click()
  await expectRoom(guest, new RegExp(`ROOM ${code} / 2 PLAYERS`))
  await expect(status).toContainText('2 PLAYERS')

  // The match starts by itself, and the server accepts shots.
  await expect(guest.locator('.match-time')).toHaveText(/^(10:00|9:\d\d)$/, { timeout: 15_000 })
  await expect(guest.locator('.ammo-value')).toHaveText('100')
  await guest.keyboard.down('Tab')
  await expect(guest.locator('.scoreboard .own')).toContainText(['VULCAN'])
  await expect(guest.locator('.scoreboard')).toContainText('DEATHS')
  await guest.keyboard.up('Tab')
  await expect(guest.locator('.scoreboard')).toBeHidden()
  await guest.mouse.down()
  await expect.poll(async () => Number(await guest.locator('.ammo-value').textContent())).toBeLessThan(97)
  await guest.mouse.up()

  await guest.keyboard.down('KeyW')
  await expect.poll(() => speed(guest)).toBeGreaterThan(5)
  await guest.keyboard.up('KeyW')

  // Pausing stops nothing, and leaving is seen at once.
  await guest.evaluate(() => document.exitPointerLock())
  await expect(guest.locator('.pause-room')).toContainText(code)
  await guest.getByRole('button', { name: 'LEAVE ROOM' }).click()
  await expect(status).toContainText('1 PLAYER /')
  expect(problems).toEqual([])

  // Training is untouched after a room.
  await guest.getByRole('button', { name: /TRAINING/ }).click()
  await expect(guest.locator('.ammo-value')).toHaveText('100')
  await expect(guest.locator('.hud-room')).toHaveText('')
  await context.close()
})

test('playing opens a match that anyone can join', async ({ page }) => {
  await page.getByRole('button', { name: /^PLAY/ }).click()
  await expectRoom(page, /1 PLAYER/)
  await expect(page.locator('.match-time')).toHaveText('WAITING FOR PLAYERS')
  await expect(page.locator('.match-score')).toHaveText('0 / 30 FRAGS   RANK 1 / 1')
})

test('a wrong code is refused with an explanation', async ({ browser }) => {
  const page = await browser.newPage()
  // The browser itself logs the refused request.
  await openGame(page)
  const join = page.getByRole('button', { name: 'JOIN ROOM' })
  await expect(join).toBeDisabled()
  await page.getByLabel('Room code').fill('zzzzz')
  await join.click()
  await expect(page.getByRole('alert')).toHaveText('Room ZZZZZ does not exist.')
  await expect(join).toBeEnabled()
  // The click had captured the mouse.
  await expect.poll(() => page.evaluate(() => document.pointerLockElement)).toBeNull()
  await page.close()
})

test('a private room with its own mode, map and rules', async ({ page: host, browser }) => {
  test.slow()
  await host.getByRole('button', { name: /CREATE ROOM/ }).click()
  const panel = host.getByRole('dialog', { name: 'New room' })
  await expect(panel.getByLabel('Friendly fire')).toBeHidden()
  await panel.getByRole('button', { name: 'TEAM DEATHMATCH' }).click()
  await expect(panel.getByRole('button', { name: 'DRYDOCK 31' })).toHaveAttribute('aria-pressed', 'true')
  await panel.getByRole('button', { name: 'SILO 12' }).click()
  await panel.getByRole('button', { name: '1 V 1' }).click()
  await panel.getByLabel('Friendly fire').check()
  await panel.getByRole('button', { name: 'OPEN THE ROOM' }).click()
  await expectRoom(host, /1 PLAYER/)
  await expect(host.locator('.match-score')).toHaveText('FURNACE (YOU) 0 / 50   COOLANT 0 / 50')
  await expect(host.locator('.hud-area')).toHaveText(/STORE|SHAFT|SILO|GANTRY/)
  const code = /ROOM (\w+)/.exec((await host.locator('.hud-room').textContent())!)![1]!

  // The guest was somewhere else, and goes back there afterwards.
  const context = await browser.newContext()
  const guest = await context.newPage()
  const problems = await openGame(guest, `/#${code}`, 'VULCAN')
  await expect(guest.getByText('LIVE FEED / SECTOR 09')).toBeVisible()
  await guest.getByRole('button', { name: 'JOIN ROOM' }).click()
  await expectRoom(guest, /2 PLAYERS/)
  await expect(guest.locator('.match-score')).toHaveText('FURNACE 0 / 50   COOLANT (YOU) 0 / 50')
  await guest.keyboard.down('Tab')
  await expect(guest.locator('.scoreboard')).toContainText('TEAM DEATHMATCH   SILO 12   50 FRAGS')
  await guest.keyboard.up('Tab')
  await guest.evaluate(() => document.exitPointerLock())
  await guest.getByRole('button', { name: 'LEAVE ROOM' }).click()
  await guest.getByRole('button', { name: /TRAINING/ }).click()
  await expect(guest.locator('.hud-area')).toHaveText('UPPER DECK')
  expect(problems).toEqual([])
  await context.close()
})

test('bots fill a room, and the statistics wait for a finished match', async ({ page }) => {
  await page.getByRole('button', { name: /STATISTICS/ }).click()
  const statistics = page.getByRole('dialog', { name: 'Statistics' })
  await expect(statistics).toContainText('No match finished yet')
  await page.keyboard.press('Escape')
  await expect(statistics).toBeHidden()

  await page.getByRole('button', { name: /CREATE ROOM/ }).click()
  const panel = page.getByRole('dialog', { name: 'New room' })
  await panel.getByRole('group', { name: 'Bots' }).getByRole('button', { name: '3', exact: true }).click()
  await panel.getByRole('group', { name: 'Bot skill' }).getByRole('button', { name: 'EASY' }).click()
  await panel.getByRole('button', { name: 'OPEN THE ROOM' }).click()
  await expectRoom(page, /1 PLAYER \+ 3 BOTS/)
  await page.keyboard.down('Tab')
  await expect(page.locator('.scoreboard')).toContainText('ANVIL')
  await expect(page.locator('.scoreboard')).toContainText('BOT')
  await expect(page.locator('.match-time')).toHaveText(/^(10:00|9:\d\d)$/, { timeout: 15_000 })
})

test('instagib gives the LANCER, without limit', async ({ page }) => {
  await page.getByRole('button', { name: 'INSTAGIB' }).click()
  await page.getByRole('button', { name: /^PLAY INSTAGIB/ }).click()
  // Somebody may already be waiting on a server that was running before the tests.
  await expectRoom(page, /\d PLAYER/)
  await expect(page.locator('.weapon-name')).toHaveText('LANCER')
  await expect(page.locator('.ammo-value')).toHaveText('∞')
})

test('bots play for the flags with mutators, and anyone may watch', async ({ page: host, browser }) => {
  // Two arenas drawn at once without a GPU.
  test.slow()
  await host.getByRole('button', { name: /CREATE ROOM/ }).click()
  const panel = host.getByRole('dialog', { name: 'New room' })
  await panel.getByRole('button', { name: 'CAPTURE THE FLAG' }).click()
  // The others have no flags.
  await expect(panel.getByRole('group', { name: 'Map' }).getByRole('button')).toHaveText([
    'TERMINAL 47',
    'CRUSHER 63',
  ])
  await panel.getByRole('group', { name: 'Bots' }).getByRole('button', { name: '3', exact: true }).click()
  await panel.getByRole('button', { name: 'MOON GRAVITY' }).click()
  await panel.getByRole('button', { name: 'OPEN THE ROOM' }).click()
  await expectRoom(host, /1 PLAYER \+ 3 BOTS/)
  await expect(host.locator('.match-score')).toHaveText(
    /^FURNACE( \(YOU\))? 0 \/ 5 {3}COOLANT( \(YOU\))? 0 \/ 5$/,
  )
  await expect(host.locator('.hud-flag')).toHaveText(['FURNACE FLAG   HOME', 'COOLANT FLAG   HOME'])
  const code = /ROOM (\w+)/.exec((await host.locator('.hud-room').textContent())!)![1]!

  const context = await browser.newContext()
  const guest = await context.newPage()
  const problems = await openGame(guest, `/#${code}`)
  await guest.getByRole('button', { name: 'WATCH' }).click()
  await expectRoom(guest, /1 PLAYER \+ 3 BOTS \/ 1 WATCHING/)
  const watch = guest.locator('.hud-watch')
  await expect(watch).toContainText(/^WATCHING /)
  const followed = await watch.textContent()
  await guest.mouse.down()
  await expect(watch).not.toHaveText(followed!)
  await guest.mouse.up()
  await guest.keyboard.press('Space')
  await expect(watch).toContainText('FREE CAMERA')
  await guest.keyboard.down('Tab')
  await expect(guest.locator('.scoreboard')).toContainText(
    'TERMINAL 47   5 CAPTURES   10 MINUTES   MOON GRAVITY',
  )
  await guest.keyboard.up('Tab')
  await guest.evaluate(() => document.exitPointerLock())
  await guest.getByRole('button', { name: /^LEAVE/ }).click()
  await expect(host.locator('.hud-room')).not.toContainText('WATCHING')
  expect(problems).toEqual([])
  await context.close()
})

test('an account is optional, keeps a name, and can be deleted', async ({ page }) => {
  // The arena loads twice, next to another test, without a GPU.
  test.slow()
  const name = `E2E_${Date.now().toString(36)}`
  await page.getByRole('button', { name: /RANKINGS/ }).click()
  const panel = page.getByRole('dialog', { name: 'Rankings' })
  await panel.getByRole('group', { name: 'Ranking' }).getByRole('button', { name: 'DUEL' }).click()
  await panel.getByLabel('NAME').fill(name)
  await panel.getByLabel(/PASSWORD/).fill('only for this test')
  await panel.getByRole('button', { name: 'CREATE ACCOUNT' }).click()
  await expect(panel.locator('strong')).toHaveText(name)
  await panel.getByRole('button', { name: 'CLOSE' }).click()

  // Remembered by the browser, and used in rooms.
  await page.reload()
  // The whole arena loads again.
  await expect(page.getByText('SIGNED IN AS')).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: /^PLAY/ }).click()
  await expectRoom(page, /\d PLAYER/)
  await page.keyboard.down('Tab')
  await expect(page.locator('.scoreboard .own')).toContainText([name])
  await page.keyboard.up('Tab')
  await page.evaluate(() => document.exitPointerLock())
  await page.getByRole('button', { name: 'LEAVE ROOM' }).click()

  // The map of the menu may be loading again: without a GPU, that freezes the page longer than a request may last.
  await expect(page.getByRole('button', { name: /^PLAY/ })).toBeEnabled({ timeout: 90_000 })
  await page.getByRole('button', { name: /RANKINGS/ }).click()
  await panel.getByRole('button', { name: 'DELETE ACCOUNT' }).click()
  await panel.getByLabel(/PASSWORD/).fill('only for this test')
  await panel.getByRole('button', { name: 'DELETE', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'SIGN IN' })).toBeVisible({ timeout: 45_000 })
})

test('a replay file that means nothing is refused with an explanation', async ({ page }) => {
  await page.getByRole('button', { name: /STATISTICS/ }).click()
  await page.getByLabel('OPEN A REPLAY FILE').setInputFiles({
    name: 'fake.replay',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('nothing'),
  })
  await expect(page.getByRole('alert')).toHaveText('This file is not a valid replay.')
})
