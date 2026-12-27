import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke, isTauri: () => true }))

/** A fresh copy each time: what the last check found is kept for as long as the app runs. */
async function fresh() {
  vi.resetModules()
  vi.stubGlobal('__APP_VERSION__', '0.1.1')
  return import('./update.ts')
}

describe('checking for a newer version', () => {
  beforeEach(() => invoke.mockReset())

  it('says which version is out', async () => {
    const update = await fresh()
    invoke.mockResolvedValue('v0.2.0')
    await update.checkForUpdate()
    expect(invoke).toHaveBeenCalledWith('update_latest')
    expect(update.updateState()).toEqual({ checking: false, newer: '0.2.0', said: 'Version 0.2.0 is out. You have 0.1.1.' })
    expect(update.releasePage('0.2.0')).toBe('https://github.com/Lammy23/type_card/releases/tag/v0.2.0')
  })

  it('says when you have the newest', async () => {
    const update = await fresh()
    invoke.mockResolvedValue('v0.1.1')
    await update.checkForUpdate()
    expect(update.updateState()).toEqual({ checking: false, newer: null, said: 'You have the newest version.' })
  })

  it('passes on why it could not tell, and keeps what it knew', async () => {
    const update = await fresh()
    invoke.mockResolvedValueOnce('v0.2.0').mockRejectedValueOnce('GitHub could not be reached.')
    await update.checkForUpdate()
    await update.checkForUpdate()
    expect(update.updateState()).toEqual({ checking: false, newer: '0.2.0', said: 'GitHub could not be reached.' })
  })

  it('asks once while a check is still going', async () => {
    const update = await fresh()
    invoke.mockResolvedValue('v0.1.1')
    await Promise.all([update.checkForUpdate(), update.checkForUpdate()])
    expect(invoke).toHaveBeenCalledTimes(1)
  })

  it('is off until the person turns it on', async () => {
    vi.resetModules()
    const { getSettings } = await import('../settings.ts')
    expect(getSettings().checkForUpdates).toBe(false)
  })
})
