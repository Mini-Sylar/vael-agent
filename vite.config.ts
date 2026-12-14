import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { agentApi } from './playground/server/plugin'

export default defineConfig({
  root: 'playground',
  plugins: [vue(), agentApi()],
  server: { port: 5290 },
})
