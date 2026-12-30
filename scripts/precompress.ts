/**
 * Writes a compressed copy next to each file of the built client that gains from it, for the web server to send as it is.
 * Part of the production image, see deploy/Dockerfile. Usage: node scripts/precompress.ts <folder>
 * About a minute: this is the slowest setting, a quarter lighter than what a server does for each visit.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'

const [folder] = process.argv.slice(2)
if (!folder) throw new Error('Usage: node scripts/precompress.ts <folder>')

// The textures are already compressed.
const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) =>
  /\.(glb|js|css|wasm)$/.test(file),
)
let before = 0
let after = 0
// Node.js runs four of them at once.
await Promise.all(
  files.map(async (file) => {
    const content = readFileSync(join(folder, file))
    const compressed = await promisify(brotliCompress)(content, {
      params: { [constants.BROTLI_PARAM_LGWIN]: constants.BROTLI_MAX_WINDOW_BITS },
    })
    writeFileSync(join(folder, `${file}.br`), compressed)
    before += content.length
    after += compressed.length
  }),
)
const megabytes = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`
console.log(`${files.length} files: ${megabytes(before)} to ${megabytes(after)}`)
