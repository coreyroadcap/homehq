import postcssCascadeLayers from '@csstools/postcss-cascade-layers'
import tailwindcss from '@tailwindcss/vite'
import legacy from '@vitejs/plugin-legacy'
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

// Older iPads stay on old Safari versions (an iPad Air 2 stops at iOS 15, an iPad Air at iOS 12).
// Modern browsers get a bundle lowered to Safari 12 syntax plus only the polyfills they need.
// Anything older gets a fully transpiled legacy bundle.
const modernTargets = ['safari >= 12', 'ios >= 12', 'chrome >= 80', 'edge >= 80', 'firefox >= 78']

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    legacy({
      targets: ['defaults', 'safari >= 10', 'ios >= 10'],
      modernTargets,
      modernPolyfills: true,
    }),
    versionFile(),
  ],
  // Tailwind wraps styles in @layer, which Safari only understands from 15.4. Flatten the layers so older Safari still gets styles.
  css: { postcss: { plugins: [postcssCascadeLayers()] } },
  build: { cssTarget: ['safari12', 'ios12', 'chrome80', 'edge80', 'firefox78'] },
  define: { __HOMEHQ_BUILD__: JSON.stringify(buildId) },
  resolve: { tsconfigPaths: true },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: api },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy: api },
  test: { include: ['src/**/*.test.ts', 'worker/**/*.test.ts', 'shared/**/*.test.ts'] },
})
