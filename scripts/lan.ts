/*
 * Hosts the game for a local network, without the Internet: `pnpm lan [address] [port]`.
 * Everyone, host included, opens the same page in a browser.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { isIPv4 } from 'node:net'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'

/** Networks between the containers of this computer. */
const VIRTUAL = /^(docker|br-|veth|virbr)/

const found = Object.entries(networkInterfaces())
  .filter(([name]) => !VIRTUAL.test(name))
  .flatMap(([, addresses]) => addresses ?? [])
  .filter(({ family, internal }) => family === 'IPv4' && !internal)
  .map(({ address }) => address)
const [address = found[0], port = '8080'] = process.argv.slice(2)
if (!address) fail('This computer is on no network. Join one, or give its address: pnpm lan 192.168.1.10')
if (!isIPv4(address)) fail(`${address} is not an IPv4 address.`)
if (!/^\d{4,5}$/.test(port) || Number(port) > 65535) fail(`${port} is not a port from 1000 to 65535.`)
const site = `http://${address}:${port}/`

const env = { ...process.env, VITE_SERVER_URL: '/', VITE_LAN_ADDRESS: site }
/** Directly, since a package manager in between would survive being stopped. */
const run = (app: string, ...command: string[]): ChildProcess =>
  spawn(process.execPath, command, { cwd: join(import.meta.dirname, '../apps', app), stdio: 'inherit', env })
const VITE = 'node_modules/vite/bin/vite.js'

const built = await new Promise((resolve) => run('client', VITE, 'build').on('exit', resolve))
if (built !== 0) fail('The game could not be built.')

// Only the web server is on the network. It passes on what is for the game server.
const programs = [run('server', 'src/index.ts'), run('client', VITE, 'preview', '--host', '--port', port)]
for (const program of programs)
  program.on('exit', (code) => {
    for (const other of programs) other.kill()
    process.exitCode ||= code ?? 0
  })
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => programs.forEach((program) => program.kill()))

// By default WSL has a network of its own, inside the computer.
const isHidden = process.env.WSL_DISTRO_NAME !== undefined && found.includes(address)
console.log(`
  LAN PARTY: ${isHidden ? 'for now, only this computer can open' : 'everyone on this network opens'}
    ${site}
  ${
    isHidden
      ? 'This is WSL: other computers need a change in Windows first, see docs/LAN_PARTY.md.'
      : 'Anyone who can reach this address can play.'
  } Ctrl+C ends the party.`)

function fail(reason: string): never {
  console.error(reason)
  process.exit(1)
}
