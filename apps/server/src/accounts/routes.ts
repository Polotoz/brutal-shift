import type { IncomingMessage, ServerResponse } from 'node:http'
import { parseMode } from '@brutal-shift/shared'
import { addressOf, RateLimit } from '../rooms/rateLimit.ts'
import { AccountError, type Account, type Accounts } from './accounts.ts'

/** A name and a password. */
const MAX_BODY_BYTES = 1024
/** Each address, every minute. */
const MAX_REQUESTS = 60
/** Requests that contain a password: guessing one must take forever. */
const MAX_PASSWORDS = 10

type Answer = { status: number; content?: unknown }

/** HTTP interface of the accounts, described in docs/ACCOUNTS.md. */
export function createAccountRoutes(accounts: Accounts) {
  const requests = new RateLimit(MAX_REQUESTS)
  const passwords = new RateLimit(MAX_PASSWORDS)

  async function answer(request: IncomingMessage): Promise<Answer> {
    const { method = 'GET', headers } = request
    const [path = ''] = (request.url ?? '').split('?')
    const forwarded = headers['x-real-ip']
    const address = addressOf(typeof forwarded === 'string' ? forwarded : undefined)
    const now = Date.now()
    if (!requests.allows(address, now)) throw new AccountError(429, 'Too many requests. Wait a minute.')
    const token = /^Bearer (\S+)$/.exec(headers.authorization ?? '')?.[1]
    const identify = (): Account => {
      const account = accounts.identify(token)
      if (!account) throw new AccountError(401, 'This session has ended. Sign in again.')
      return account
    }
    const readPassword = async (): Promise<Record<string, unknown>> => {
      if (!passwords.allows(address, now)) throw new AccountError(429, 'Too many attempts. Wait a minute.')
      return readBody(request)
    }

    switch (`${method} ${path}`) {
      case 'POST /accounts': {
        const { name, password } = await readPassword()
        return { status: 201, content: await accounts.register(name, password) }
      }
      case 'POST /sessions': {
        const { name, password } = await readPassword()
        return { status: 201, content: await accounts.signIn(name, password) }
      }
      case 'DELETE /sessions':
        accounts.signOut(token)
        return { status: 204 }
      case 'GET /account':
        return { status: 200, content: accounts.profileOf(identify()) }
      case 'DELETE /account': {
        const account = identify()
        const { password } = await readPassword()
        await accounts.remove(account, password)
        return { status: 204 }
      }
    }
    const mode = method === 'GET' ? parseMode(/^\/rankings\/(\w+)$/.exec(path)?.[1]) : null
    if (mode) return { status: 200, content: accounts.ranking(mode) }
    throw new AccountError(404, 'Not found.')
  }

  return (request: IncomingMessage, response: ServerResponse): void => {
    // Any site may ask: without cookies, a browser never adds the session of its visitor by itself.
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Cache-Control', 'no-store')
    if (request.method === 'OPTIONS') {
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE')
      response.setHeader('Access-Control-Allow-Headers', 'authorization, content-type')
      response.writeHead(204).end()
      return
    }
    const send = ({ status, content }: Answer) => {
      response.writeHead(status, content === undefined ? {} : { 'Content-Type': 'application/json' })
      response.end(content === undefined ? undefined : JSON.stringify(content))
    }
    answer(request).then(send, (error: unknown) => {
      if (error instanceof AccountError) send({ status: error.status, content: { message: error.message } })
      else {
        console.error(error)
        send({ status: 500, content: { message: 'Something went wrong.' } })
      }
    })
  }
}

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new AccountError(413, 'This request is too long.')
    chunks.push(chunk)
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (typeof value === 'object' && value !== null) return value as Record<string, unknown>
  } catch (error) {
    throw new AccountError(400, 'This request is not valid JSON.', { cause: error })
  }
  throw new AccountError(400, 'This request is not valid JSON.')
}
