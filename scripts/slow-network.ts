/**
 * Puts a bad connection in front of the local server, to feel and measure the network code.
 *
 *   pnpm dev:network [latency] [jitter] [loss]
 *
 * Latency and jitter are in milliseconds, for a round trip. Loss is a percentage: as with a real TCP
 * connection nothing disappears, but a lost packet delays everything behind it. Then open the game
 * with `?server=http://localhost:2568`.
 */
import { createServer, connect, type Socket } from 'node:net'

const LISTEN_PORT = 2568
const SERVER_PORT = Number(process.env.PORT ?? 2567)
const HOST = '127.0.0.1'
/** A packet is sent again once the three packets after it have arrived, milliseconds. */
const DETECTION = 50
const REPORT_SECONDS = 5

const [latency = 100, jitter = 30, loss = 1] = process.argv.slice(2).map(Number)
if (![latency, jitter, loss].every((value) => value >= 0)) {
  console.error('Usage: pnpm dev:network [latency in ms] [jitter in ms] [loss in %]')
  process.exit(1)
}

const bytes = { up: 0, down: 0 }

function relay(from: Socket, to: Socket, direction: keyof typeof bytes): void {
  const queue: (() => void)[] = []
  let last = 0
  const later = (action: () => void) => {
    const isLost = Math.random() * 100 < loss
    const delay = (latency + Math.random() * jitter) / 2 + (isLost ? latency + DETECTION : 0)
    // Never before what was sent earlier.
    last = Math.max(last, performance.now() + delay)
    // Timers this close may fire in any order: each one runs the oldest action instead of its own.
    queue.push(action)
    setTimeout(() => queue.shift()?.(), last - performance.now())
  }
  from.on('data', (chunk) => {
    bytes[direction] += chunk.length
    later(() => to.write(chunk))
  })
  from.on('end', () => later(() => to.end()))
  from.on('error', () => to.destroy())
}

createServer((client) => {
  const server = connect(SERVER_PORT, HOST)
  client.setNoDelay()
  server.setNoDelay()
  relay(client, server, 'up')
  relay(server, client, 'down')
}).listen(LISTEN_PORT, HOST, () => {
  console.log(`${latency} ms of latency, ${jitter} ms of jitter, ${loss}% of loss to port ${SERVER_PORT}.`)
  console.log(`Open http://localhost:5173/?server=http://localhost:${LISTEN_PORT}`)
})

setInterval(() => {
  const rate = (total: number) => `${(total / 1024 / REPORT_SECONDS).toFixed(1)} KB/s`
  if (bytes.up + bytes.down > 0) console.log(`Sent ${rate(bytes.up)}, received ${rate(bytes.down)}`)
  bytes.up = bytes.down = 0
}, REPORT_SECONDS * 1000)
