/**
 * Builds modelled rooms: geometry and light in Blender, then compression. See docs/VISUAL_PIPELINE.md.
 * Usage: pnpm room [samples] [room...], all of them by default. Needs the Docker image of `art/blender`.
 * Takes 6 to 8 minutes for each.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt, prune, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import {
  buildMapSurfaces,
  lightingFingerprint,
  MAP_IDS,
  MAPS,
  splitByVolumes,
  type MapDefinition,
  type ModelledRoom,
  type Surface,
} from '../packages/shared/src/index.ts'

const IMAGE = 'brutal-shift-blender'
const [samples = '32', ...names] = process.argv.slice(2)
const all = MAP_IDS.flatMap((id) => (MAPS[id].rooms ?? []).map((room) => ({ map: MAPS[id], room })))
const chosen = names.length ? all.filter(({ room }) => names.includes(room.id)) : all
if (!/^\d+$/.test(samples) || chosen.length < names.length)
  throw new Error(`Usage: pnpm room [samples] [room...], among ${all.map(({ room }) => room.id).join(', ')}`)

const root = join(import.meta.dirname, '..')
const output = join(root, 'apps/client/public/assets/rooms')
for (const { map, room } of chosen) await build(map, room)

async function build(map: MapDefinition, room: ModelledRoom): Promise<void> {
  const work = mkdtempSync(join(tmpdir(), 'brutal-shift-room-'))
  try {
    writeFileSync(join(work, 'room.json'), JSON.stringify(describe(map, room)))
    const { uid, gid } = userInfo()
    const access = [
      '--user',
      `${uid}:${gid}`,
      '-e',
      'HOME=/tmp',
      '-v',
      `${root}/art:/art:ro`,
      '-v',
      `${work}:/work`,
    ]
    const command = ['python', '/art/blender/build.py', '/work/room.json', '/work', '--samples', samples]
    execFileSync('docker', ['run', '--rm', '--network', 'none', ...access, IMAGE, ...command], {
      stdio: 'inherit',
    })
    mkdirSync(output, { recursive: true })
    await compress(join(work, `${room.id}.glb`), join(output, `${room.id}.glb`))
    for (const file of [`${room.id}.ktx2`, `${room.id}.json`])
      copyFileSync(join(work, file), join(output, file))
    copyFileSync(join(work, `${room.id}.blend`), join(root, 'art/blender', `${room.id}.blend`))
    for (const kind of ['glb', 'ktx2'])
      console.log(
        `${room.id}.${kind}: ${Math.round(statSync(join(output, `${room.id}.${kind}`)).size / 1024)} KB`,
      )
  } finally {
    rmSync(work, { recursive: true })
  }
}

/** What Blender needs to know: the surfaces to replace, what surrounds them, and the lights. */
function describe(map: MapDefinition, room: ModelledRoom) {
  const { inside, outside } = splitByVolumes(buildMapSurfaces(map).surfaces, room.volumes)
  const round = (value: number) => Math.round(value * 1e4) / 1e4
  const flatten = ({ material, brush, decal, vertices, normals }: Surface) => ({
    material,
    brush,
    decal,
    points: vertices.map(({ x, y, z }) => [round(x), round(y), round(z)]),
    normal: [normals[0]!.x, normals[0]!.y, normals[0]!.z].map(round),
  })
  return {
    fingerprint: lightingFingerprint(map),
    id: room.id,
    volumes: room.volumes,
    brushes: map.brushes,
    lights: map.bakedLights,
    effects: map.effects,
    inside: inside.map(flatten),
    outside: outside.filter(({ material }) => material !== 'decal').map(flatten),
  }
}

async function compress(from: string, to: string): Promise<void> {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  const model = await io.read(from)
  // Texture coordinates go beyond 1 on purpose: they are kept as they are, with a warning for each mesh.
  model.setLogger(new Logger(Logger.Verbosity.ERROR))
  await model.transform(
    weld(),
    // The game has its own materials and only reads their names.
    prune({ keepAttributes: true }),
    meshopt({ encoder: MeshoptEncoder, quantizePosition: 14, quantizeTexcoord: 16, quantizeNormal: 8 }),
  )
  await io.write(to, model)
  const primitives = model
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
  const triangles = primitives.reduce((sum, primitive) => sum + primitive.getIndices()!.getCount() / 3, 0)
  console.log(`${triangles} triangles in ${primitives.length} meshes`)
}
