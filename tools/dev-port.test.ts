import { createServer, type Server } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_DEV_PORT, devUrlConfig, findFreePort, portIsFree } from './dev-port.ts'

const open: Server[] = []

/** Takes a port the way another program would, and keeps it until the test ends. */
function occupy(port = 0): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(port, () => {
      open.push(server)
      const address = server.address()
      if (address === null || typeof address === 'string') reject(new Error('The server has no port.'))
      else resolve(address.port)
    })
  })
}

/** A port nothing is using, to stand in for the desktop window's own. */
async function freePort(): Promise<number> {
  const port = await occupy()
  const server = open.pop()
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
  return port
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))))
})

describe('the desktop port', () => {
  it('asks for 1420 first', () => {
    expect(DEFAULT_DEV_PORT).toBe(1420)
  })

  it('keeps the port it is given when nothing has it', async () => {
    const port = await freePort()
    expect(await findFreePort(port)).toBe(port)
  })

  it('takes the next free port when another program has the first', async () => {
    const taken = await occupy()
    const found = await findFreePort(taken)
    expect(found).toBeGreaterThan(taken)
    expect(await portIsFree(found)).toBe(true)
    // The first free port, not just any free one.
    for (let port = taken + 1; port < found; port += 1) expect(await portIsFree(port)).toBe(false)
  })

  it('sees a program that only listens on the loopback address', async () => {
    const taken = await new Promise<number>((resolve, reject) => {
      const server = createServer()
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => {
        open.push(server)
        resolve((server.address() as { port: number }).port)
      })
    })
    expect(await portIsFree(taken)).toBe(false)
    expect(await findFreePort(taken)).toBeGreaterThan(taken)
  })

  it('says so when every port in the range is taken', async () => {
    const taken = await occupy()
    await expect(findFreePort(taken, taken)).rejects.toThrow(`No free port from ${taken} to ${taken}.`)
  })

  it('points the window at the port Vite was given', () => {
    expect(JSON.parse(devUrlConfig(1421))).toEqual({ build: { devUrl: 'http://localhost:1421' } })
  })
})
