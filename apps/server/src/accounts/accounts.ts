import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { chmodSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  isAccountName,
  isPassword,
  type AccountProfile,
  type AccountSession,
  type MatchReport,
  type ModeId,
  type ModeRecord,
  type Ranking,
} from '@brutal-shift/shared'

export interface Account {
  id: number
  name: string
}

/** Why something was refused, in words for the player. */
export class AccountError extends Error {
  readonly status: number

  constructor(status: number, message: string, options?: ErrorOptions) {
    super(message, options)
    this.status = status
  }
}

const RESERVED = new Set(['OPERATOR', 'GUEST'])
const SESSION_MILLISECONDS = 30 * 24 * 3600 * 1000
const RANKING_LENGTH = 20
const HASH_BYTES = 32
/** About 0.2 s and 32 MB for each password. Changing it makes the stored ones useless. */
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 2 ** 20 }
/** Passwords checked at once: more would take the memory of the game. */
const MAX_CHECKS = 4

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    salt BLOB NOT NULL,
    password BLOB NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (
    token BLOB PRIMARY KEY,
    account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS sessions_of_account ON sessions (account);
  CREATE TABLE IF NOT EXISTS records (
    account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
    mode TEXT NOT NULL,
    matches INTEGER NOT NULL,
    wins INTEGER NOT NULL,
    frags INTEGER NOT NULL,
    deaths INTEGER NOT NULL,
    assists INTEGER NOT NULL,
    captures INTEGER NOT NULL,
    seconds REAL NOT NULL,
    PRIMARY KEY (account, mode)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS ranking ON records (mode, wins DESC, frags DESC);
`

const NUMBERS = 'matches, wins, frags, deaths, assists, captures, seconds'

/** Accounts, their sessions and what they did, in one SQLite file. Keeps nothing else about anyone. */
export class Accounts {
  private readonly database: DatabaseSync
  private checks = 0

  /** `path` may be `:memory:`. */
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.database = new DatabaseSync(path)
    // Passwords, even hashed, are nobody else's business on this computer.
    if (path !== ':memory:') chmodSync(path, 0o600)
    // Writing never waits for the disk in the middle of a match.
    this.database.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; ${SCHEMA}`)
  }

  close(): void {
    this.database.close()
  }

  async register(name: unknown, password: unknown): Promise<AccountSession> {
    if (!isAccountName(name)) throw new AccountError(400, 'Use 3 to 16 letters, digits, - or _ for the name.')
    // What guests are called.
    if (RESERVED.has(name.toUpperCase())) throw new AccountError(409, 'This name is taken.')
    if (!isPassword(password)) throw new AccountError(400, 'Use at least 10 characters for the password.')
    const salt = randomBytes(16)
    const hash = await this.hash(password, salt)
    const { changes, lastInsertRowid } = this.database
      .prepare(
        'INSERT INTO accounts (name, salt, password, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
      )
      .run(name, salt, hash, Date.now())
    if (changes === 0) throw new AccountError(409, 'This name is taken.')
    return this.open({ id: Number(lastInsertRowid), name })
  }

  isTaken(name: string): boolean {
    return this.database.prepare('SELECT 1 FROM accounts WHERE name = ?').get(name) !== undefined
  }

  async signIn(name: unknown, password: unknown): Promise<AccountSession> {
    return this.open(await this.verify(name, password))
  }

  signOut(token: unknown): void {
    if (typeof token === 'string')
      this.database.prepare('DELETE FROM sessions WHERE token = ?').run(digest(token))
  }

  /** Whose session this is, null when it means nothing any more. */
  identify(token: unknown): Account | null {
    if (typeof token !== 'string' || token.length > 100) return null
    const found = this.database
      .prepare(
        `SELECT id, name FROM sessions JOIN accounts ON id = account
         WHERE token = ? AND expires_at > ?`,
      )
      .get(digest(token), Date.now())
    return found ? { id: Number(found.id), name: String(found.name) } : null
  }

  /** Forgets everything about an account. */
  async remove({ name }: Account, password: unknown): Promise<void> {
    const { id } = await this.verify(name, password)
    this.database.prepare('DELETE FROM accounts WHERE id = ?').run(id)
  }

  profileOf({ id, name }: Account): AccountProfile {
    const records = this.database
      .prepare(`SELECT mode, ${NUMBERS} FROM records WHERE account = ? ORDER BY matches DESC`)
      .all(id) as unknown as ModeRecord[]
    return { name, records }
  }

  ranking(mode: ModeId): Ranking {
    return this.database
      .prepare(
        `SELECT name, ${NUMBERS} FROM records JOIN accounts ON id = account
         WHERE mode = ? ORDER BY wins DESC, frags DESC, matches, account LIMIT ?`,
      )
      .all(mode, RANKING_LENGTH) as unknown as Ranking
  }

  /** Adds a finished match. An account deleted meanwhile stays deleted. */
  record(id: number, { mode, won, frags, deaths, assists, captures, seconds }: MatchReport): void {
    this.database
      .prepare(
        `INSERT INTO records (account, mode, ${NUMBERS})
         SELECT id, ?, 1, ?, ?, ?, ?, ?, ? FROM accounts WHERE id = ?
         ON CONFLICT DO UPDATE SET
           matches = matches + 1, wins = wins + excluded.wins, frags = frags + excluded.frags,
           deaths = deaths + excluded.deaths, assists = assists + excluded.assists,
           captures = captures + excluded.captures, seconds = seconds + excluded.seconds`,
      )
      .run(mode, Number(won), frags, deaths, assists, captures, seconds, id)
  }

  private open({ id, name }: Account): AccountSession {
    const token = randomBytes(32).toString('base64url')
    const now = Date.now()
    this.database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now)
    this.database
      .prepare('INSERT INTO sessions (token, account, expires_at) VALUES (?, ?, ?)')
      .run(digest(token), id, now + SESSION_MILLISECONDS)
    return { name, token }
  }

  private async verify(name: unknown, password: unknown): Promise<Account> {
    const isPlausible = isAccountName(name) && isPassword(password)
    const found = isPlausible
      ? this.database.prepare('SELECT id, name, salt, password FROM accounts WHERE name = ?').get(name)
      : undefined
    const salt = found ? (found.salt as Uint8Array) : randomBytes(16)
    // An unknown name takes as long as a wrong password, and gets the same answer.
    const hash = await this.hash(isPlausible ? password : '', salt)
    if (!found || !timingSafeEqual(hash, found.password as Uint8Array))
      throw new AccountError(401, 'Wrong name or password.')
    return { id: Number(found.id), name: String(found.name) }
  }

  /** Outside of the main thread: matches go on meanwhile. */
  private async hash(password: string, salt: Uint8Array): Promise<Buffer> {
    if (this.checks >= MAX_CHECKS) throw new AccountError(503, 'The server is busy. Try again.')
    this.checks++
    try {
      return await new Promise((resolve, reject) =>
        // The same password may be typed in several ways.
        scrypt(password.normalize('NFKC'), salt, HASH_BYTES, COST, (error, key) =>
          error ? reject(error) : resolve(key),
        ),
      )
    } finally {
      this.checks--
    }
  }
}

/** Whoever reads the file cannot use the sessions. Tokens are random: no need for a slow function. */
const digest = (token: string): Buffer => createHash('sha256').update(token).digest()
