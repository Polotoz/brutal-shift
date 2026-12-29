import { createGameServer } from './gameServer.ts'

const port = Number(process.env.PORT ?? 2567)
const host = process.env.HOST ?? '127.0.0.1'

function fail(error: unknown): never {
  const isTaken = error instanceof Error && 'code' in error && error.code === 'EADDRINUSE'
  console.error(isTaken ? `Port ${port} is already in use. Set PORT to another value.` : error)
  process.exit(1)
}

try {
  const server = await createGameServer()
  // Colyseus only reports the errors that come after it started to listen.
  server.transport.server?.once('error', fail)
  await server.listen(port, host)
  console.log(`BRUTAL//SHIFT server listening on http://${host}:${port}`)
} catch (error) {
  fail(error)
}
