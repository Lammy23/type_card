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
}

const dir = join(import.meta.dirname, '.')
const filesUnder = (path: string): string[] => readdirSync(path, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? filesUnder(join(path, entry.name)) : [join(path, entry.name)])
const screens = filesUnder(dir)
  .filter((file) => file.endsWith('.tsx'))
  .flatMap((file) => {
    const source = readFileSync(file, 'utf8')
    return [...source.matchAll(/<main\s+className="screen ([\w-]+)"([^>]*)>/g)].map((match) => ({
      file,
      name: match[1],
      navigable: /\bdata-arrow-nav\b/.test(match[2]),
    }))
  })

describe('keyboard navigation on every screen', () => {
  it('finds the screens', () => {
    expect(screens.map((screen) => screen.name)).toEqual(
      expect.arrayContaining(['today-pane', 'set-pane', 'play', 'vault', 'edit']),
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

/**
 * A panel over the frame is a dialog, not a screen, so the test above does not
 * see it. Settings is the one with controls to walk, and has to opt in too.
 */
describe('keyboard navigation in the settings panel', () => {
  it('can be walked with J and K', () => {
    expect(readFileSync(join(dir, 'settings', 'SettingsScreen.tsx'), 'utf8')).toMatch(/<SettingsPanel\b/)
    expect(readFileSync(join(dir, '..', 'lammy-kit', 'SettingsPanel.tsx'), 'utf8')).toMatch(/data-arrow-nav="focus"/)
  })
})

/**
 * Every setting can be searched for, which only holds while every setting is
 * made through the helpers that give the search its name and line: `range`,
 * `toggle` and `custom`. A switch or a slider drawn straight into a section
 * would be in the panel and missing from the search.
 */
describe('search in the settings panel', () => {
  const source = readFileSync(join(dir, '..', 'lammy-kit', 'SettingsPanel.tsx'), 'utf8')
  const settings = readFileSync(join(dir, 'settings', 'SettingsScreen.tsx'), 'utf8')

  it('has a search, reached with Ctrl+F', () => {
    expect(source).toMatch(/<search className="settings-search">/)
    expect(source).toMatch(/aria-keyshortcuts="Control\+F"/)
  })

  it('lists each section\'s settings as entries the search reads, not as a body of its own', () => {
    expect(settings).not.toMatch(/^\s*body:/m)
    expect(settings).toMatch(/entries: \[/)
  })

  it('draws switches and sliders only through the helpers', () => {
    expect([...settings.matchAll(/<Switch\b/g)]).toHaveLength(1)
    expect([...settings.matchAll(/<Slider\b/g)]).toHaveLength(1)
  })
})

/**
 * Small-step buttons repeat while held (see hold.ts). A stepper's buttons are
 * the square ones beside a number, so each of those must opt in. A button that
 * starts, opens, deletes or switches something must not.
 */
describe('press and hold on step buttons', () => {
  const buttons = [...filesUnder(dir), ...filesUnder(join(dir, '..', 'lammy-kit'))]
    .filter((file) => file.endsWith('.tsx'))
    .flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/<(?:button|Button)\b([^>]*?)>/gs)].map((match) => ({ file, attributes: match[1] })),
    )
  const steppers = buttons.filter((button) => /\bsize=\"square\"/.test(button.attributes))

  it('finds the step buttons', () => {
    expect(steppers.length).toBeGreaterThanOrEqual(2)
  })

  it('has every step button repeat while held', () => {
    for (const button of steppers) {
      expect(button.attributes, `a step button in ${button.file} needs data-repeat`).toMatch(/\bdata-repeat\b/)
    }
  })

  it('never repeats a button that does more than take a small step', () => {
    for (const button of buttons.filter((candidate) => /\bdata-repeat\b/.test(candidate.attributes))) {
      expect(button.attributes, `only step buttons may repeat (${button.file})`).toMatch(/\bsize=\"square\"/)
    }
  })
})

/** The Lammy 10K rules: Lucide for icons, shadcn/ui parts for controls. Nothing drawn by hand, nothing bespoke. */
describe('components and icons', () => {
  const scripts = filesUnder(join(dir, '..')).filter((file) => file.endsWith('.tsx'))
  const text = (file: string) => readFileSync(file, 'utf8')

  it('draws no icon by hand', () => {
    for (const file of scripts) expect(text(file), `${file} draws an svg by hand`).not.toMatch(/<svg\b|<path\b/)
  })

  it('takes its icons from Lucide', () => {
    expect(text(join(dir, '..', 'lammy-kit', 'icons.tsx'))).toContain("from 'lucide-react'")
  })

  it('has no styled button or switch written from scratch', () => {
    for (const file of scripts.filter((candidate) => !candidate.includes(join('lammy-kit', 'ui')))) {
      expect(text(file), `${file} has a bare button styled as .btn`).not.toMatch(/<button\b[^>]*\bclassName=("[^"]*|\{[^}]*)\bbtn\b/s)
      expect(text(file), `${file} has a hand-made switch`).not.toMatch(/role="switch"|role="tablist"/)
    }
  })
})
