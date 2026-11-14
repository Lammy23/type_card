import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Every screen's buttons can be reached with Up and Down, or J and K. A
 * screen opts in by putting `data-arrow-nav` on its root (see keys.ts), and
 * forgetting it is easy: the Mastery screen shipped without it once. This
 * reads each screen's source and fails for any screen that is neither opted
 * in nor listed below with the reason it does not need to be.
 */
const EXEMPT: Record<string, string> = {
  splash: 'shows "Opening…" for a moment and has no controls',
  play: 'every key is typing; Esc, Enter and the summary keys are handled by the screen',
  home: 'J and K choose a set, and each set names its own keys',
}

const dir = join(import.meta.dirname, '.')
const screens = readdirSync(dir)
  .filter((file) => file.endsWith('.tsx'))
  .flatMap((file) => {
    const source = readFileSync(join(dir, file), 'utf8')
    return [...source.matchAll(/<main\s+className="screen ([\w-]+)"([^>]*)>/g)].map((match) => ({
      file,
      name: match[1],
      navigable: /\bdata-arrow-nav\b/.test(match[2]),
    }))
  })

describe('keyboard navigation on every screen', () => {
  it('finds the screens', () => {
    expect(screens.map((screen) => screen.name)).toEqual(
      expect.arrayContaining(['home', 'play', 'settings', 'vault', 'grid-screen']),
    )
  })

  it.each(screens.map((screen) => [screen.name, screen] as const))('%s can be walked with J and K', (name, screen) => {
    if (EXEMPT[name]) {
      expect(screen.navigable, `${name} is exempt (${EXEMPT[name]}) but also opts in; drop one`).toBe(false)
      return
    }
    expect(screen.navigable, `<main className="screen ${name}"> in ${screen.file} needs data-arrow-nav`).toBe(true)
  })

  it('lists no exemption for a screen that no longer exists', () => {
    for (const name of Object.keys(EXEMPT)) expect(screens.map((screen) => screen.name)).toContain(name)
  })
})
