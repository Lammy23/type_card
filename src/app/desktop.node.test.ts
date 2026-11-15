import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The rules that make the app a desktop program and not a page, and the ones
 * that keep its colours in the theme. They are written down in
 * .claude/skills/lammy-10k, and each is easy to break without noticing: one
 * `cursor: pointer`, one hex value in a new rule. These read the source and
 * fail when that has happened.
 */
const dir = join(import.meta.dirname, '.')
const read = (file: string) => readFileSync(join(dir, file), 'utf8')
const sheets = ['styles.css', 'frame.css'].map((file) => ({ file, css: read(file) }))
const screens = readdirSync(dir).filter((file) => file.endsWith('.tsx'))

describe('the pointer', () => {
  it('is never the pointing hand: that is for links to the web, and the app has none', () => {
    for (const { file, css } of sheets) expect(css, `${file} has cursor: pointer`).not.toMatch(/cursor:\s*pointer/)
  })
})

describe('colour', () => {
  it('is named only in the theme tokens at the top of styles.css', () => {
    for (const { file, css } of sheets) {
      // Everything after the two blocks of tokens. A mask is black where the picture shows, which is not a colour of the app's.
      const rules = file === 'styles.css' ? css.slice(css.indexOf('*,\n*::before')) : css
      const lines = rules.split('\n').filter((line) => /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(line) && !/linear-gradient\(to (right|bottom), transparent, #000/.test(line))
      expect(lines, `${file} names a colour outside the theme`).toEqual([])
    }
  })

  it('is never written into a component', () => {
    for (const file of screens) {
      expect(read(file), `${file} has a colour in it`).not.toMatch(/['"`]#[0-9a-f]{3,8}['"`]|rgba?\(/i)
    }
  })
})

describe('the window', () => {
  it('is dragged by its bar', () => {
    expect(read('WindowBar.tsx')).toMatch(/<header className=.*titlebar.* data-tauri-drag-region>/)
  })

  it('has a bar on every screen that takes the whole of it', () => {
    // The frame and a session draw their own. Everything else is wrapped in a Window.
    expect(read('Frame.tsx')).toContain('<WindowBar>')
    expect(read('PlayScreen.tsx')).toContain('<WindowBar className="playbar">')
    const app = read('App.tsx')
    for (const screen of ['<VaultScreen', '<main className="screen splash">']) {
      const at = app.indexOf(screen)
      expect(at, `${screen} is in App.tsx`).toBeGreaterThan(-1)
      expect(app.slice(Math.max(0, at - 40), at), `${screen} is inside a Window`).toContain('<Window>')
    }
  })

  it('never scrolls as a whole', () => {
    expect(sheets[0].css).toMatch(/html,\nbody \{[^}]*overflow: hidden;[^}]*overscroll-behavior: none;/)
  })
})

describe('motion', () => {
  it('names what it changes, and never changes everything', () => {
    for (const { file, css } of sheets) expect(css, `${file} has transition: all`).not.toMatch(/transition:\s*all\b/)
  })
})
