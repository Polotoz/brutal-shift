import { defineConfig } from '@playwright/test'

/** `BASE_URL` tests a site that already runs, instead of the production build served here. */
const running = process.env.BASE_URL

/** Runs against the production build, with software rendering so that no GPU is required. */
export default defineConfig({
  testDir: 'tests',
  // Without a GPU, the reflections of each modelled room take 3 s: SECTOR 09 needs 30 s alone, twice that next to another test.
  timeout: 240_000,
  fullyParallel: true,
  // Without a GPU, one arena already uses every core, and some tests draw two.
  workers: 1,
  use: {
    baseURL: running ?? 'http://localhost:4173',
    // The production setup signs its own certificate when it is tried on this computer.
    ignoreHTTPSErrors: running?.startsWith('https://localhost') ?? false,
    viewport: { width: 640, height: 400 },
    // Same layout with a quarter of the pixels: software rendering is slow.
    deviceScaleFactor: 0.5,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        launchOptions: {
          args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
        },
      },
    },
    { name: 'firefox', use: { browserName: 'firefox' } },
    // WebKit only captures the mouse in a real window.
    { name: 'webkit', use: { browserName: 'webkit', headless: false } },
  ],
  webServer: running
    ? []
    : [
        { command: 'pnpm build && pnpm preview', url: 'http://localhost:4173', reuseExistingServer: true },
        {
          command: 'pnpm --filter @brutal-shift/server run start',
          env: { DATABASE: ':memory:' },
          url: 'http://localhost:2567/health',
          reuseExistingServer: true,
        },
      ],
})
