import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vitest/config'

// In development, `npm run dev:api` serves the Worker API and local D1 database on port 8787.
const api = { '/api': 'http://127.0.0.1:8787' }

// Each build gets its own id. The app compares it with /version.json to notice a new deploy.
const buildId = process.env.GITHUB_SHA?.slice(0, 12) || new Date().toISOString()

function versionFile(): Plugin {
  return {
    name: 'homehq-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: buildId }) })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile()],
  define: { __HOMEHQ_BUILD__: JSON.stringify(buildId) },
  resolve: { tsconfigPaths: true },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: api },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy: api },
  test: { include: ['src/**/*.test.ts', 'worker/**/*.test.ts', 'shared/**/*.test.ts'] },
})
