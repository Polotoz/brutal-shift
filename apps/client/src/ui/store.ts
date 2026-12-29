import { DEFAULT_MOVEMENT, MOVEMENT_TUNING_RANGES, type TunableMovementKey } from '@brutal-shift/shared'
import { reactive, toRaw, watch } from 'vue'
import { account } from '../account/account.ts'
import type { Game } from '../core/game.ts'
import type { CommandHost } from '../debug/commands.ts'
import { ConnectionError, type Destination } from '../networking/server.ts'
import { ReplayError } from '../replay/format.ts'
import { keepReplay, openReplay } from '../replay/storage.ts'
import { settings } from '../settings/settings.ts'
import { recordMatch } from '../statistics/career.ts'

export type Screen = 'loading' | 'error' | 'menu' | 'playing' | 'tuning' | 'paused'

/** Interface state shared by the Vue components. */
export const ui = reactive({
  screen: 'loading' as Screen,
  settingsOpen: false,
  tuningOpen: false,
  consoleOpen: false,
  /** Rules of a new private room. */
  roomPanelOpen: false,
  statisticsOpen: false,
  accountOpen: false,
  error: '',
  /** The browser refuses to capture the mouse for about a second after Escape. */
  lockRefused: false,
  /** Code of the current room, null while training alone. */
  room: null as string | null,
  /** Seeing a room or a replay without playing. */
  watching: null as 'room' | 'replay' | null,
  connecting: false,
  /** Another map is being prepared behind the menu. */
  mapLoading: false,
  /** Why the last room could not be entered, or ended. */
  roomProblem: '',
})

const TUNING_KEY = 'brutal-shift.movement'
export const TUNING_KEYS = Object.keys(MOVEMENT_TUNING_RANGES) as TunableMovementKey[]
export const tuning = reactive(loadTuning())

/** Kept while the console is closed. */
export const consoleLines = reactive(['DEVELOPER CONSOLE. Type help for the commands.'])
export const consoleHistory: string[] = []

let game: Game

function loadTuning(): Record<TunableMovementKey, number> {
  const values = Object.fromEntries(TUNING_KEYS.map((k) => [k, DEFAULT_MOVEMENT[k]])) as Record<
    TunableMovementKey,
    number
  >
  let stored: unknown = null
  try {
    stored = JSON.parse(localStorage.getItem(TUNING_KEY) ?? 'null')
  } catch (error) {
    console.warn('Stored movement tuning is corrupted, using defaults.', error)
  }
  if (typeof stored !== 'object' || stored === null) return values
  for (const key of TUNING_KEYS) {
    const value = (stored as Record<string, unknown>)[key]
    const [min, max] = MOVEMENT_TUNING_RANGES[key]
    if (typeof value === 'number' && value >= min && value <= max) values[key] = value
  }
  return values
}

export function resetTuning(): void {
  for (const key of TUNING_KEYS) tuning[key] = DEFAULT_MOVEMENT[key]
}

export const commandHost = (): CommandHost => game.commandHost(tuning, settings)

/** Full movement configuration, ready to paste into configuration/movement.ts. */
export const exportTuning = (): string => JSON.stringify({ ...game.movement }, null, 2)

export function connectGame(instance: Game): void {
  game = instance
  watch(settings, () => game.applySettings(structuredClone(toRawDeep())), { flush: 'sync' })
  watch(
    tuning,
    () => {
      Object.assign(game.movement, toRaw(tuning))
      localStorage.setItem(TUNING_KEY, JSON.stringify(tuning))
    },
    { immediate: true },
  )
  watch(() => settings.trainingMap, showTrainingMap)
  // The mouse stays captured while typing a command, but must not fire.
  watch(
    () => ui.consoleOpen,
    (open) => game.input.setEnabled(!open && (ui.screen === 'playing' || ui.screen === 'tuning')),
    { flush: 'sync' },
  )
  game.input.onPointerLockChange = (locked) => {
    // The mouse is captured before the room is ready.
    if (ui.connecting) return
    if (locked) enter('playing')
    else if (ui.screen === 'playing') enter(ui.tuningOpen ? 'tuning' : 'paused')
  }
  game.onMatchEnded = (report, recorder) => {
    const at = recordMatch(report)
    const recording = recorder.finish(at)
    if (recording)
      keepReplay(at, recording).catch((error: unknown) => console.warn('The replay was not kept.', error))
  }
  game.onRoomClosed = () => {
    quitToMenu()
    ui.roomProblem = 'The connection to the room was lost.'
  }
  // Otherwise the server keeps the player for a while, waiting for a reconnection.
  window.addEventListener('pagehide', () => {
    if (ui.room) quitToMenu()
  })
  window.addEventListener('keydown', (event) => {
    if (event.code === 'F3') {
      event.preventDefault()
      game.debug.toggle()
    } else if (event.code === 'F4' && !event.altKey) {
      event.preventDefault()
      game.hud.toggleTraining()
    } else if (event.code === 'F2') {
      event.preventDefault()
      toggleTuning()
    } else if (event.code === 'Backquote' && ui.screen !== 'menu' && !ui.settingsOpen) {
      event.preventDefault()
      if (!event.repeat) toggleConsole()
    } else if (event.code === 'Escape' && !event.repeat) {
      if (ui.settingsOpen) ui.settingsOpen = false
      else if (ui.roomPanelOpen) ui.roomPanelOpen = false
      else if (ui.statisticsOpen) ui.statisticsOpen = false
      else if (ui.accountOpen) ui.accountOpen = false
      else if (ui.screen === 'tuning') enter('paused')
    }
  })
}

/** Settings without any reactive proxy, nested bindings included. */
const toRawDeep = () => ({ ...toRaw(settings), bindings: { ...toRaw(settings).bindings } })

function enter(screen: Screen): void {
  ui.screen = screen
  ui.consoleOpen = false
  game.setMode(screen === 'menu' ? 'menu' : screen === 'paused' ? 'paused' : 'playing')
}

/** Opens the map chosen for the training, which is the one behind the menu. */
async function showTrainingMap(): Promise<void> {
  ui.mapLoading = true
  try {
    await game.openMap(settings.trainingMap)
  } catch (error) {
    console.error(error)
    ui.roomProblem = 'The map could not be loaded.'
  } finally {
    ui.mapLoading = false
  }
}

/** Starts or resumes play. Must be called from a user gesture. */
export async function play(): Promise<void> {
  ui.lockRefused = false
  ui.settingsOpen = false
  game.startAudio()
  if (!(await game.input.lock())) {
    ui.lockRefused = true
    if (ui.screen === 'menu') enter('paused')
  }
}

/** Must be called from a user gesture. */
export const enterRoom = (to: Destination): Promise<void> =>
  visit(async () => (ui.room = await game.enterRoom(to, account.token)))

/** Must be called from a user gesture. */
export const watchRoom = (code: string): Promise<void> =>
  visit(async () => {
    ui.room = await game.watchRoom(code)
    ui.watching = 'room'
  })

/** `file` may come from anyone. Must be called from a user gesture. */
export const watchReplay = (file: Blob | Promise<Blob>): Promise<void> =>
  visit(async () => {
    await game.playReplay(await openReplay(await file))
    ui.watching = 'replay'
  })

async function visit(open: () => Promise<unknown>): Promise<void> {
  if (ui.connecting) return
  ui.connecting = true
  ui.roomPanelOpen = false
  ui.statisticsOpen = false
  ui.roomProblem = ''
  game.startAudio()
  // At once: Safari only accepts it right after the click, and opening the room takes a moment.
  const locking = game.input.lock()
  try {
    await open()
  } catch (error) {
    const isExpected = error instanceof ConnectionError || error instanceof ReplayError
    if (!isExpected) console.error(error)
    ui.roomProblem = isExpected ? error.message : 'Something went wrong. Try again.'
    // Still connecting: a capture that comes late must not start a game.
    await locking
    game.input.unlock()
    void showTrainingMap()
    return
  } finally {
    ui.connecting = false
  }
  await locking
  ui.lockRefused = !game.input.locked
  enter(game.input.locked ? 'playing' : 'paused')
}

export function quitToMenu(): void {
  game.leaveRoom()
  ui.room = null
  ui.watching = null
  ui.tuningOpen = false
  ui.settingsOpen = false
  ui.lockRefused = false
  enter('menu')
  game.input.unlock()
  void showTrainingMap()
}

function toggleConsole(): void {
  // Rooms are the same for everyone: no commands, no tuning.
  if (ui.room || ui.watching || !['playing', 'tuning', 'paused'].includes(ui.screen)) return
  ui.consoleOpen = !ui.consoleOpen
}

export function toggleTuning(): void {
  if (ui.room || ui.watching) return
  if (ui.screen !== 'playing' && ui.screen !== 'tuning' && ui.screen !== 'paused') return
  ui.tuningOpen = !ui.tuningOpen
  if (ui.tuningOpen) {
    enter('tuning')
    game.input.unlock()
  } else if (ui.screen === 'tuning') {
    void play()
  }
}

export const showMenu = (): void => enter('menu')

export async function toggleFullscreen(): Promise<void> {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
