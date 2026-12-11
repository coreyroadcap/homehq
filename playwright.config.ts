import { defineConfig, devices } from '@playwright/test'

const phase2 = process.env.HOMEHQ_E2E_PHASE2 === '1'
const port = phase2 ? 5174 : 5175
const baseURL = `http://127.0.0.1:${port}`
const fixtureUrl = process.env.HOMEHQ_E2E_PHASE2_URL
const fixtureKey = process.env.HOMEHQ_E2E_PHASE2_KEY

if (phase2 && (fixtureUrl !== 'http://127.0.0.1:54421' || !fixtureKey)) {
  throw new Error('Configure a disposable Phase 2 Supabase project on loopback port 54421.')
}

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: phase2 ? 'test-results/phase2' : 'test-results/foundation',
  testMatch: phase2 ? '**/household-calendar.spec.ts' : '**/app-shell.spec.ts',
  use: { baseURL, locale: 'en-US', trace: 'retain-on-failure' },
  webServer: {
    command: `npm run dev -- --port ${port}`,
    url: baseURL,
    env: {
      VITE_SUPABASE_URL: phase2 ? fixtureUrl ?? '' : '',
      VITE_SUPABASE_PUBLISHABLE_KEY: phase2 ? fixtureKey ?? '' : '',
    },
  },
  projects: phase2 ? [{ name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } }] : [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone-chromium', use: { ...devices['Pixel 7'] } },
    { name: 'phone-webkit', use: { ...devices['iPhone 13'] } },
    { name: 'tablet-webkit', use: { ...devices['iPad Mini'] } },
  ],
})
