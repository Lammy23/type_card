import { beforeEach, expect, it, vi } from 'vitest'

const desktop = vi.hoisted(() => ({ calls: [] as Array<[string, unknown]>, size: { width: 900, height: 700 } }))
vi.mock('../../vault/index.ts', () => ({ isDesktop: true }))
vi.mock('@tauri-apps/api/window', () => {
  class LogicalSize { width: number; height: number; constructor(width: number, height: number) { this.width = width; this.height = height } }
  class PhysicalSize { width: number; height: number; constructor(width: number, height: number) { this.width = width; this.height = height } }
  return { LogicalSize, PhysicalSize, getCurrentWindow: () => ({
    innerSize: async () => desktop.size,
    setMinSize: async (size: unknown) => { desktop.calls.push(['min', size]) },
    setSize: async (size: unknown) => { desktop.calls.push(['size', size]) },
    setAlwaysOnTop: async (on: boolean) => { desktop.calls.push(['top', on]) },
  }) }
})
beforeEach(() => {
  vi.resetModules()
  desktop.calls.length = 0
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) })
})
it('restores the 400px minimum after leaving compact mode', async () => {
  const { setCompact } = await import('./compact.ts')
  await setCompact(true)
  await setCompact(false)
  expect(desktop.calls.filter(([kind]) => kind === 'min').map(([, size]) => size)).toEqual([
    expect.objectContaining({ width: 400, height: 340 }),
    expect.objectContaining({ width: 400, height: 520 }),
  ])
  expect(desktop.calls.at(-1)?.[1]).toEqual(expect.objectContaining({ width: 900, height: 700 }))
})
