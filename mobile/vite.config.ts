import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import wails from '../wails.json' with { type: 'json' }

export default defineConfig({
  plugins: [vue()],
  define: { 'import.meta.env.VITE_CODEBOX_VERSION': JSON.stringify(wails.info.productVersion) },
  base: './',
})
