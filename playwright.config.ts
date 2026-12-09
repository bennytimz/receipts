import { defineConfig, devices } from '@playwright/test';

// Local only: runs against `npm run dev:mock` (Mock GitHub, PGlite, fixture AI).
// One worker and one browser, to stay kind to small machines.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:8888',
    trace: 'retain-on-failure',
    reducedMotion: 'reduce',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && node scripts/dev-mock.mjs --fresh',
    url: 'http://localhost:8888/api/health',
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
