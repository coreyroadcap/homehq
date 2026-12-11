import { defineConfig, devices } from '@playwright/test'

// The calendar scenario needs the Worker API with a fresh local D1 database.
const calendar = process.env.HOMEHQ_E2E_CALENDAR === '1'
const port = calendar ? 5174 : 5175
const baseURL = `http://127.0.0.1:${port}`
const e2eState = '.wrangler/e2e'

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: calendar ? 'test-results/calendar' : 'test-results/foundation',
  testMatch: calendar ? '**/household-calendar.spec.ts' : '**/app-shell.spec.ts',
  use: { baseURL, locale: 'en-US', trace: 'retain-on-failure' },
  webServer: [
    ...(calendar ? [{
      command: `rm -rf ${e2eState} && wrangler d1 migrations apply homehq --local --persist-to ${e2eState}`
        + ` && wrangler dev --port 8787 --ip 127.0.0.1 --persist-to ${e2eState} --var HOMEHQ_DEV_NO_ACCESS:1`,
      url: 'http://127.0.0.1:8787/api/household',
      reuseExistingServer: false,
    }] : []),
    { command: `npm run dev -- --port ${port}`, url: baseURL },
  ],
  projects: calendar ? [{ name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } }] : [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone-chromium', use: { ...devices['Pixel 7'] } },
    { name: 'phone-webkit', use: { ...devices['iPhone 13'] } },
    { name: 'tablet-webkit', use: { ...devices['iPad Mini'] } },
  ],
})
