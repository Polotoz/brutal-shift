import { readFileSync } from 'node:fs'
import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin, type ProxyOptions } from 'vite'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

/** `pnpm preview` and the browser tests have the security policies of production, plus the local game server. */
const productionPolicies: Plugin = {
  name: 'production-policies',
  configurePreviewServer({ middlewares }) {
    const caddyfile = readFileSync(new URL('../../deploy/Caddyfile', import.meta.url), 'utf8')
    const [page, worker] = [...caddyfile.matchAll(/Content-Security-Policy "([^"]+)"/g)].map(
      ([, policy]) => policy!,
    )
    const local = page!.replace('connect-src', 'connect-src http://localhost:2567 ws://localhost:2567')
    middlewares.use((request, response, next) => {
      const isWorker = request.url === '/assets/basis/worker.js'
      response.setHeader('Content-Security-Policy', isWorker ? worker! : local)
      next()
    })
  },
}

/** `pnpm lan` serves the game and its server under one address. */
const gameServer: ProxyOptions = {
  target: 'http://127.0.0.1:2567',
  ws: true,
  configure: (proxy) => {
    // The server limits each address: visitors must not choose theirs.
    proxy.on('proxyReq', (outgoing, { socket }) =>
      outgoing.setHeader('X-Real-IP', socket.remoteAddress ?? 'unknown'),
    )
  },
}

export default defineConfig({
  plugins: [vue(), productionPolicies],
  define: { __BUILD_VERSION__: JSON.stringify(version) },
  server: { port: 5173, strictPort: true },
  preview: {
    port: 4173,
    strictPort: true,
    // Rooms are looked for with requests, then played through a WebSocket.
    proxy: {
      '/health': gameServer,
      '/api': gameServer,
      '/matchmake': gameServer,
      '^/.*[?&]sessionId=': gameServer,
    },
  },
  // three.js and the Rapier WASM payload are legitimately large.
  build: { target: 'es2024', chunkSizeWarningLimit: 6000 },
})
