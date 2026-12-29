import { MOVEMENT_TUNING_RANGES, type TunableMovementKey, type Vec3, vec3 } from '@brutal-shift/shared'
import { WORLD_VIEWS, type WorldViewId } from './worldView.ts'

/** What the commands act on. Every toggle returns the new state. */
export interface CommandHost {
  tuning: Record<TunableMovementKey, number>
  settings: { showFps: boolean; invulnerable: boolean; fullArsenal: boolean }
  position(): Vec3
  /** False when there is no room for the player there. */
  teleport(position: Vec3): boolean
  toggleNoclip(): boolean
  toggleDiagnostics(): boolean
  toggleView(id: WorldViewId): boolean
  giveAll(): void
  kill(): void
  respawn(): void
  restart(): void
  reload(): void
}

interface Command {
  usage: string
  help: string
  run(host: CommandHost, args: string[]): string
}

const onOff = (value: boolean): string => (value ? 'ON' : 'OFF')

/** Short names for the values tuned most often. The full names work too. */
const ALIASES: Record<string, TunableMovementKey> = {
  friction: 'groundFriction',
  slope: 'maxSlopeDegrees',
}
const TUNABLE = Object.keys(MOVEMENT_TUNING_RANGES) as TunableMovementKey[]
const findTunable = (name: string): TunableMovementKey | undefined =>
  ALIASES[name.toLowerCase()] ?? TUNABLE.find((key) => key.toLowerCase() === name.toLowerCase())

const COMMANDS: Record<string, Command> = {
  help: {
    usage: 'help',
    help: 'this list',
    run: () => {
      const width = Math.max(...Object.values(COMMANDS).map(({ usage }) => usage.length))
      return Object.values(COMMANDS)
        .map(({ usage, help }) => `${usage.padEnd(width)}  ${help}`)
        .join('\n')
    },
  },
  stats: {
    usage: 'stats',
    help: 'diagnostics, as F3',
    run: (host) => `diagnostics ${onOff(host.toggleDiagnostics())}`,
  },
  showfps: {
    usage: 'showfps',
    help: 'frame rate counter',
    run: ({ settings }) => `fps counter ${onOff((settings.showFps = !settings.showFps))}`,
  },
  god: {
    usage: 'god',
    help: 'take no damage (the pit still kills)',
    run: ({ settings }) => `god ${onOff((settings.invulnerable = !settings.invulnerable))}`,
  },
  infiniteammo: {
    usage: 'infiniteammo',
    help: 'every weapon, unlimited ammunition',
    run: ({ settings }) => `infiniteammo ${onOff((settings.fullArsenal = !settings.fullArsenal))}`,
  },
  noclip: {
    usage: 'noclip',
    help: 'fly through walls',
    run: (host) => `noclip ${onOff(host.toggleNoclip())}`,
  },
  give: {
    usage: 'give all',
    help: 'weapons, ammunition, health and armor',
    run: (host, [what]) => {
      if (what !== 'all') return 'usage: give all'
      host.giveAll()
      return 'given'
    },
  },
  teleport: {
    usage: 'teleport x y z',
    help: 'move to a position in meters; without numbers, show the current one',
    run: (host, args) => {
      const at = host.position()
      if (args.length === 0) return [at.x, at.y, at.z].map((n) => n.toFixed(2)).join(' ')
      const [x, y, z] = args.map(Number)
      if (args.length !== 3 || ![x, y, z].every(Number.isFinite)) return 'usage: teleport x y z'
      return host.teleport(vec3(x, y, z)) ? 'moved' : 'no room there'
    },
  },
  set: {
    usage: 'set name value',
    help: 'change a movement value; without arguments, list them',
    run: ({ tuning }, [name, value]) => {
      if (!name) return TUNABLE.map((key) => `${key.toLowerCase()} ${tuning[key]}`).join('\n')
      const key = findTunable(name)
      if (!key) return `unknown value: ${name}`
      const [min, max] = MOVEMENT_TUNING_RANGES[key]
      if (value === undefined) return `${key.toLowerCase()} ${tuning[key]} (${min} to ${max})`
      const number = Number(value)
      if (!(number >= min && number <= max)) return `${key.toLowerCase()} goes from ${min} to ${max}`
      tuning[key] = number
      return `${key.toLowerCase()} ${number}`
    },
  },
  ...Object.fromEntries(
    WORLD_VIEWS.map((id): [string, Command] => [
      `show${id}`,
      {
        usage: `show${id}`,
        help: `outline ${id}`,
        run: (host) => `${id} ${onOff(host.toggleView(id))}`,
      },
    ]),
  ),
  respawn: { usage: 'respawn', help: 'next spawn point', run: (host) => (host.respawn(), 'respawned') },
  kill: { usage: 'kill', help: 'die here', run: (host) => (host.kill(), 'killed') },
  restart: {
    usage: 'restart',
    help: 'start the session over',
    run: (host) => (host.restart(), 'restarted'),
  },
  reloadmap: {
    usage: 'reloadmap',
    help: 'reload the page with the latest map',
    run: (host) => (host.reload(), 'reloading'),
  },
}

/** Executes one line and returns the text to print. */
export function runCommand(line: string, host: CommandHost): string {
  const [name = '', ...args] = line.trim().split(/\s+/)
  const command = Object.hasOwn(COMMANDS, name.toLowerCase()) && COMMANDS[name.toLowerCase()]
  return command ? command.run(host, args) : `unknown command: ${name} (try help)`
}

export const COMMAND_NAMES = Object.keys(COMMANDS)
