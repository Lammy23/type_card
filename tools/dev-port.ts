import { createServer } from 'node:net'

/**
 * The port the desktop window asks Vite for first. Tauri's `devUrl` points at
 * it too, so the launcher and Vite have to agree on the number before either
 * one starts.
 */
export const DEFAULT_DEV_PORT = 1420

/** Whether nothing on this computer is listening on `port`. */
export function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    // A probe is not a listener: it never accepts a connection.
    server.unref()
    server.once('error', () => resolve(false))
    server.listen(port, () => server.close(() => resolve(true)))
  })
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
