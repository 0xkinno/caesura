import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react(), nodePolyfills({ include: ['buffer', 'process', 'os', 'util', 'stream', 'path', 'events', 'crypto', 'assert', 'constants'], globals: { Buffer: true, process: true, global: true } })],
  resolve: { alias: { '@glasses': fileURLToPath(new URL('../glasses/src', import.meta.url)), '@facts': fileURLToPath(new URL('../../docs/FACTS.json', import.meta.url)) } },
  server: { fs: { allow: ['../..'] } },
  build: { target: 'esnext', chunkSizeWarningLimit: 2500 },
})
