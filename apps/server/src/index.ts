import { createGameServer } from './gameServer.ts'

const port = Number(process.env.PORT ?? 2567)
const host = process.env.HOST ?? '127.0.0.1'

try {
  const server = await createGameServer()
  await server.listen(port, host)
  console.log(`BRUTAL//SHIFT server listening on http://${host}:${port}`)
} catch (error) {
  const isTaken = error instanceof Error && 'code' in error && error.code === 'EADDRINUSE'
  console.error(isTaken ? `Port ${port} is already in use. Set PORT to another value.` : error)
  process.exit(1)
}
