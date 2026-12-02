import { defineConfig, devices } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  fullyParallel: true,
  workers: 4,
  reporter: [['list'], ['json', { outputFile: 'test-results/e2e.json' }]],
  use: { baseURL: 'http://127.0.0.1:4317', trace: 'off', acceptDownloads: true },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: { command: 'TWOBYTWO_OFFLINE=1 npx vite --port 4317 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4317', reuseExistingServer: false, timeout: 60_000 },
})
