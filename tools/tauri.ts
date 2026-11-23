import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { devUrlConfig, findFreePort } from './dev-port.ts'

/**
 * `npm run tauri` with a desktop window that can move off port 1420.
 *
 * `tauri dev` starts Vite itself (see `beforeDevCommand`), but it reads
 * `devUrl` before Vite runs, so Vite cannot tell it which port it took. This
 * picks the port first, hands it to Vite through the environment and to Tauri
 * through `--config`, and lets every other Tauri command through untouched.
 */

const require = createRequire(import.meta.url)
const cli = require.resolve('@tauri-apps/cli/tauri.js')
const args = process.argv.slice(2)

async function main(): Promise<void> {
  const env = { ...process.env }

  if (args[0] === 'dev') {
    const port = await findFreePort()
    env.TAURI_DEV_PORT = String(port)
    // Right after `dev`, so a `--` for the app's own arguments stays last.
    args.splice(1, 0, '--config', devUrlConfig(port))
    console.log(`Type Card's window will load http://localhost:${port}`)
  }

  const child = spawn(process.execPath, [cli, ...args], { stdio: 'inherit', env })
  child.on('error', (error) => {
    console.error(`Could not start Tauri: ${error.message}`)
    process.exit(1)
  })
  child.on('exit', (code, signal) => {
    process.exit(signal ? 1 : (code ?? 0))
  })
}

await main()
