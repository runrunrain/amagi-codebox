import vue from '../frontend/node_modules/@vitejs/plugin-vue/dist/index.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// Test-only server: expose the root e2e harness, without changing app/Vite policy.
export default {
  root,
  plugins: [vue()],
  optimizeDeps: { include: ['vue', 'pinia'] },
  resolve: { alias: { vue: fileURLToPath(new URL('../frontend/node_modules/vue/dist/vue.runtime.esm-bundler.js', import.meta.url)), pinia: fileURLToPath(new URL('../frontend/node_modules/pinia/dist/pinia.mjs', import.meta.url)) } },
  server: { host: '127.0.0.1', port: 5187, strictPort: true, fs: { allow: [root] } },
};
