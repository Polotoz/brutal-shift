import type { CompressedTexture, CompressedTextureMipmap, WebGLRenderer } from 'three'
import transcoderUrl from 'three/addons/libs/basis/basis_transcoder.wasm?url'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'

/**
 * Loader of KTX2 textures. By default it writes the code of its worker in the browser, where the security policy of the
 * page forbids what the decoder does. A worker with its own address has its own policy, see deploy/Caddyfile.
 */
export function createTextureLoader(gl: WebGLRenderer): KTX2Loader {
  const loader = new KTX2Loader().detectSupport(gl)
  loader.transcoderPending = fetch(transcoderUrl)
    .then((response) => response.arrayBuffer())
    .then((binary) =>
      loader.workerPool.setWorkerCreator(() => {
        const worker = new Worker(`${import.meta.env.BASE_URL}assets/basis/worker.js`)
        const transcoderBinary = binary.slice(0)
        worker.postMessage({ type: 'init', config: loader.workerConfig, transcoderBinary }, [
          transcoderBinary,
        ])
        return worker
      }),
    )
  return loader
}

/** Without its largest size, a texture takes a quarter of the memory. `all` are the mipmaps it was loaded with. */
export function limitSize(texture: CompressedTexture, all: CompressedTextureMipmap[], high: boolean): void {
  const mipmaps = high ? all : all.slice(1)
  if (texture.mipmaps?.length === mipmaps.length) return
  texture.mipmaps = mipmaps
  const { width, height } = mipmaps[0]!
  Object.assign(texture.image, { width, height })
  texture.dispose()
  texture.needsUpdate = true
}
