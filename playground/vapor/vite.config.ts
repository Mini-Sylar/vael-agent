import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// The Vapor build of the changes page, for `pnpm check:vapor`. gen-vapor.mjs writes Changes.vue here.
export default defineConfig({
  root: 'playground/vapor',
  // Its own cache, so it can run beside the main playground.
  cacheDir: 'node_modules/.vite-vapor',
  resolve: { conditions: ['vapor', 'module', 'browser', 'development'] },
  plugins: [vue()],
  server: { port: 5292, strictPort: true, fs: { allow: ['../..'] } },
})
