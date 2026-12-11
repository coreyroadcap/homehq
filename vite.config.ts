import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// In development, `npm run dev:api` serves the Worker API and local D1 database on port 8787.
const api = { '/api': 'http://127.0.0.1:8787' }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { tsconfigPaths: true },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: api },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy: api },
  test: { include: ['src/**/*.test.ts', 'worker/**/*.test.ts'] },
})
