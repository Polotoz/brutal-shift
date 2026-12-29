import { readReplay, ReplayError, type Replay } from './format.ts'

/** The last matches. Older ones make room for the new ones. */
const KEPT = 10
/** Far above what a match takes: a small file could otherwise unfold into gigabytes. */
const MAX_BYTES = 64_000_000
const STORE = 'replays'

const promised = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('The storage of the browser failed.'))
  })

function open(): Promise<IDBDatabase> {
  const request = indexedDB.open('brutal-shift', 1)
  request.onupgradeneeded = () => request.result.createObjectStore(STORE)
  return promised(request)
}

/** `use` must only wait for requests of the store: the transaction ends otherwise. */
async function withStore<T>(
  mode: IDBTransactionMode,
  use: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  const database = await open()
  try {
    return await use(database.transaction(STORE, mode).objectStore(STORE))
  } finally {
    database.close()
  }
}

/** Keeps a recording under the time at which its match ended. */
export async function keepReplay(at: number, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
  const packed = await new Response(
    new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')),
  ).arrayBuffer()
  await withStore('readwrite', async (store) => {
    await promised(store.put(packed, at))
    const keys = await promised(store.getAllKeys())
    for (const key of keys.slice(0, -KEPT)) store.delete(key)
  })
}

/** Times of the matches that can be seen again. */
export const listReplays = async (): Promise<number[]> =>
  (await withStore('readonly', (store) => promised(store.getAllKeys()))).filter(
    (key) => typeof key === 'number',
  )

/** As a file: what `openReplay` reads. */
export async function loadReplay(at: number): Promise<Blob> {
  const packed: unknown = await withStore('readonly', (store) => promised(store.get(at)))
  if (!(packed instanceof ArrayBuffer)) throw new ReplayError('This replay is no longer there.')
  return new Blob([packed], { type: 'application/gzip' })
}

/** Reads a file that anyone may have made. Throws a ReplayError when it is not a replay. */
export async function openReplay(file: Blob): Promise<Replay> {
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > MAX_BYTES) throw new ReplayError('This file is too large for a replay.')
      chunks.push(value)
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    if (error instanceof ReplayError) throw error
    throw new ReplayError('This file is not a valid replay.', { cause: error })
  }
  const bytes = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    bytes.set(chunk, at)
    at += chunk.length
  }
  return readReplay(bytes)
}
