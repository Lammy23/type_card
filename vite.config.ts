import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { cliBundle } from './tools/bundle-cli.ts'

// Tauri sets this when the dev server has to be reachable from another device.
const host = process.env.TAURI_DEV_HOST

export default defineConfig({
  // The version in package.json, for the About panel.
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '') },

  plugins: [react(), cliBundle()],

  // Keep Rust compiler output visible when Vite starts under `tauri dev`.
  clearScreen: false,
  server: {
    // Tauri's devUrl points at this port, so fail instead of picking another one.
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },

  build: {
    // The bundle is read from disk inside the app, so one file of this size is fine.
    chunkSizeWarningLimit: 900,
  },

  test: {
    // The core has no DOM, so its tests run in plain Node.
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
