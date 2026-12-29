/**
 * Builds the weapons, the gloves of the player and the operators: shapes and textures in Blender, then compression.
 * Usage: pnpm weapons [riveter|...|hands...]. Needs the Docker image of `art/blender`. See docs/VISUAL_PIPELINE.md.
 * `SIZE=1024 SAMPLES=4 pnpm weapons` is a quick draft.
 */
import { execFile } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt, prune, simplify, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { WEAPON_IDS } from '../packages/shared/src/index.ts'

const OPERATORS = ['foreman', 'diver', 'lampman'] as const
const NAMES = [...WEAPON_IDS, 'hands', ...OPERATORS] as const
type Name = (typeof NAMES)[number]
/** At once. Each one uses three threads. */
const WORKERS = 2
/** Share of the triangles kept for weapons on the floor or in the hands of others. */
const FAR_RATIO = 0.12
/** Operators have a single model: nobody sees one from as close as their own weapon. */
const OPERATOR_RATIO = 0.17

const { SIZE = '2048', SAMPLES = '8' } = process.env
const asked = process.argv.slice(2)
const unknown = asked.find((name) => !NAMES.some((each) => each === name))
if (unknown !== undefined || !/^\d+$/.test(SIZE) || !/^\d+$/.test(SAMPLES))
  throw new Error(`Usage: pnpm weapons [${NAMES.join('|')}...]`)
const names = NAMES.filter((name) => asked.length === 0 || asked.includes(name))

const root = join(import.meta.dirname, '..')
const output = join(root, 'apps/client/public/assets/weapons')
const fonts = dirname(
  createRequire(join(root, 'apps/client/package.json')).resolve(
    '@fontsource/big-shoulders-stencil/files/big-shoulders-stencil-latin-900-normal.woff2',
  ),
)
const work = mkdtempSync(join(tmpdir(), 'brutal-shift-weapons-'))
mkdirSync(output, { recursive: true })
try {
  const queue = [...names]
  const worker = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) await build(name)
  }
  await Promise.all(Array.from({ length: WORKERS }, worker))
} finally {
  rmSync(work, { recursive: true })
}

async function build(name: Name): Promise<void> {
  const { uid, gid } = userInfo()
  const mounts = [`${root}/art:/art:ro`, `${fonts}:/fonts:ro`, `${work}:/work`].flatMap((each) => [
    '-v',
    each,
  ])
  const access = ['run', '--rm', '--user', `${uid}:${gid}`, '-e', 'HOME=/tmp', ...mounts]
  const command = ['python', '/art/blender/weapons.py', '/work', name, '--size', SIZE, '--samples', SAMPLES]
  const { stdout } = await promisify(execFile)('docker', [...access, 'brutal-shift-blender', ...command], {
    maxBuffer: 2 ** 26,
  })
  console.log(stdout.match(/^\[.*$/gm)?.join('\n'))
  await compress(name)
  for (const kind of ['color', 'orm', 'normal']) {
    const file = `${name}-${kind}.ktx2`
    copyFileSync(join(work, file), join(output, file))
    console.log(`${file}: ${Math.round(statSync(join(output, file)).size / 1024)} KB`)
  }
}

/** The model for close views and, for weapons, a lighter one in its own file. Operators only have the lighter one. */
async function compress(name: Name): Promise<void> {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  const isOperator = OPERATORS.some((each) => each === name)
  for (const isFar of name === 'hands' ? [false] : isOperator ? [true] : [false, true]) {
    const model = await io.read(join(work, `${name}.glb`))
    model.setLogger(new Logger(Logger.Verbosity.ERROR))
    // Read by the game: where the shots leave from, and where the left hand holds.
    model
      .getRoot()
      .getDefaultScene()!
      .setExtras(JSON.parse(readFileSync(join(work, `${name}.json`), 'utf8')) as Record<string, unknown>)
    await model.transform(
      weld(),
      ...(isFar
        ? [
            simplify({
              simplifier: MeshoptSimplifier,
              ratio: isOperator ? OPERATOR_RATIO : FAR_RATIO,
              error: isOperator ? 0.006 : 0.02,
            }),
          ]
        : []),
      prune({ keepAttributes: true }),
      meshopt({ encoder: MeshoptEncoder, quantizePosition: 14, quantizeTexcoord: 14, quantizeNormal: 10 }),
    )
    const file = join(output, `${name}${isFar ? '-far' : ''}.glb`)
    await io.write(file, model)
    const triangles = model
      .getRoot()
      .listMeshes()
      .flatMap((mesh) => mesh.listPrimitives())
      .reduce((sum, primitive) => sum + primitive.getIndices()!.getCount() / 3, 0)
    console.log(
      `${name}${isFar ? '-far' : ''}.glb: ${triangles} triangles, ${Math.round(statSync(file).size / 1024)} KB`,
    )
  }
}
