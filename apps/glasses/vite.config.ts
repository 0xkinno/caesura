import { defineConfig } from 'vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

export default defineConfig({
  base: './',
  plugins: [nodePolyfills({ include: ['buffer', 'process', 'os', 'util', 'stream', 'path', 'events', 'crypto', 'assert', 'constants'], globals: { Buffer: true, process: true, global: true } })],
  server: { host: true, port: 5173 },
  build: { target: 'esnext', sourcemap: false, chunkSizeWarningLimit: 2500 },
})
