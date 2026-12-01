import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testIgnore: 'node/**', // the logic tests run in Node itself (npm run test:node)
  // scenarios simulate up to a minute of game time each
  timeout: 120_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // (on CI one more try: a few scenes roll dice, and a slow runner tips a rare one over; passed on the second it's
  // reported as flaky, not lost)
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    ...devices['Desktop Chrome']
  },
  webServer: {
    command: 'node tests/serve.mjs',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI
  }
});
