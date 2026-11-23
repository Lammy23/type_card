import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { cliBundle } from './tools/bundle-cli.ts'
import { DEFAULT_DEV_PORT } from './tools/dev-port.ts'

// Tauri sets this when the dev server has to be reachable from another device.
const host = process.env.TAURI_DEV_HOST

// `npm run tauri dev` picks a free port, starting at 1420, and tells Vite and
// Tauri the same number. A plain `npm run dev` leaves it unset and may take
// the next free port by itself.
const requestedPort = Number(process.env.TAURI_DEV_PORT)
const pinnedPort = Number.isInteger(requestedPort) && requestedPort > 0
const devPort = pinnedPort ? requestedPort : DEFAULT_DEV_PORT

// Tauri sets TAURI_ENV_* for `beforeDevCommand`. Reaching here without the
// launcher's port (`npx tauri dev`, `cargo tauri dev`) means the window will
// load 1420 whatever Vite does, so moving to another port would show whatever
// else owns 1420. Stop with Vite's own "port in use" error instead.
const underTauri = process.env.TAURI_ENV_PLATFORM !== undefined

export default defineConfig({
  // The version in package.json, for the About panel.
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '') },

  plugins: [react(), cliBundle()],

  // Keep Rust compiler output visible when Vite starts under `tauri dev`.
  clearScreen: false,
  server: {
    // The desktop window loads this port. The launcher pins it; a plain
    // `npm run dev` moves on when something else already has it.
    port: devPort,
    strictPort: pinnedPort || underTauri,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: devPort + 1 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },

  build: {
    // The bundle is read from disk inside the app, so one file of this size is fine.
    chunkSizeWarningLimit: 900,
  },

  test: {
    // The core has no DOM, so its tests run in plain Node. The launcher's
    // tests need only sockets, which Node has.
    environment: 'node',
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts'],
  },
})
