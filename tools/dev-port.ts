import { createServer } from 'node:net'

/**
 * The port the desktop window asks Vite for first. Tauri's `devUrl` points at
 * it too, so the launcher and Vite have to agree on the number before either
 * one starts.
 */
export const DEFAULT_DEV_PORT = 1420

/** Whether `host` has nothing listening on `port`. A host this computer cannot bind counts as free. */
function hostIsFree(port: number, host?: string): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    // A probe is not a listener: it never accepts a connection.
    server.unref()
    server.once('error', (error: NodeJS.ErrnoException) => {
      resolve(error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT')
    })
    server.listen(port, host, () => server.close(() => resolve(true)))
  })
}

/**
 * Whether nothing on this computer is listening on `port`. Probing only the
 * wildcard address is not enough: on macOS and Windows another program bound
 * to just 127.0.0.1 or ::1 does not stop it, yet it is the address `localhost`
 * (and so the window) reaches. So every address the window may use is probed.
 */
export async function portIsFree(port: number): Promise<boolean> {
  for (const host of [undefined, '127.0.0.1', '::1']) {
    if (!(await hostIsFree(port, host))) return false
  }
  return true
}

/**
 * The first port at or after `from` that nothing is using. Another program
 * may already hold 1420, and then the window opens on 1421, 1422 and so on
 * rather than failing to start.
 */
export async function findFreePort(from: number = DEFAULT_DEV_PORT, to = 65535): Promise<number> {
  for (let port = from; port <= to; port += 1) {
    if (await portIsFree(port)) return port
  }
  throw new Error(`No free port from ${from} to ${to}.`)
}

/**
 * The config Tauri merges over `tauri.conf.json`, so the window loads the
 * port Vite was told to take.
 */
export function devUrlConfig(port: number): string {
  return JSON.stringify({ build: { devUrl: `http://localhost:${port}` } })
}
