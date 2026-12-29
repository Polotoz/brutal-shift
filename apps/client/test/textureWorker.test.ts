import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import transcoder from 'three/addons/libs/basis/basis_transcoder.js?raw'
import { expect, it } from 'vitest'

/** What three.js puts together in the browser. See `textureLoader.ts`. After an update: `pnpm test -u`. */
it('publishes the texture decoder of the installed three.js', async () => {
  const parts = KTX2Loader as unknown as Record<string, object>
  const constants = ['EngineFormat', 'EngineType', 'TranscoderFormat', 'BasisFormat'].map(
    (name) => `let _${name} = ${JSON.stringify(parts[name])}`,
  )
  const worker = parts.BasisWorker!.toString()
  const body = [
    '// Parts of three.js (MIT) and Basis Universal (Apache-2.0). Written by textureWorker.test.ts.',
    ...constants,
    transcoder,
    worker.slice(worker.indexOf('{') + 1, worker.lastIndexOf('}')),
  ].join('\n')
  await expect(body).toMatchFileSnapshot('../public/assets/basis/worker.js')
})
