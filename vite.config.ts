import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const { build } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { build: { buildVersion: string } }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __CAMPUSCUE_VERSION__: JSON.stringify(build.buildVersion),
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:4173',
    },
  },
})
