import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { componentColours, fontFamilies, listProblems, literalColours, pointerCursor, remoteRequests, type Source, transitionAll, unnamedIconButtons, windowPermissions, windowScroll } from '../../kit/checks.ts'

/**
 * The rules that make the app a desktop program and not a page, and the ones
 * that keep its colours and fonts in the theme. They are written down in the
 * lammy-10k skill, and most are checked by this program's own checks
 * (src/kit/checks.ts, originally from the old kit). The few below them are
 * this program's own.
 */
const root = join(import.meta.dirname, '../../..')
const dir = join(import.meta.dirname, '..')
const read = (file: string) => readFileSync(join(dir, file), 'utf8')

function filesUnder(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(join(path, entry.name)) : [join(path, entry.name)]))
}
const source = (path: string): Source => ({ file: relative(root, path).replaceAll('\\', '/'), text: readFileSync(path, 'utf8') })
const all = filesUnder(join(root, 'src'))
  .filter((path) => !/\.test\.ts$/.test(path))
  .map(source)
const sheets = all.filter(({ file }) => file.endsWith('.css'))
const scripts = all.filter(({ file }) => /\.(ts|tsx)$/.test(file))
const pages = ['index.html'].map((file) => source(join(root, file)))
const capability = source(join(root, 'src-tauri/capabilities/default.json'))
const none = (problems: ReturnType<typeof literalColours>) => expect(listProblems(problems)).toEqual([])

describe('the house rules the kit checks', () => {
  it('finds the stylesheets and the scripts', () => {
    expect(sheets.map(({ file }) => file)).toEqual(expect.arrayContaining(['src/app/styles.css', 'src/app/frame.css', 'src/kit/icons.css']))
    expect(scripts.length).toBeGreaterThan(40)
  })

  // The themes are data: theme.ts is where their colours and faces are written.
  // A mask is black where the picture shows, which is not a colour of the app's.
  it('names colour only in the theme tokens', () => none([...literalColours(sheets, [/transparent, #000/]), ...componentColours(scripts.filter(({ file }) => file !== 'src/theme.ts'))]))
  it('names fonts only in the font tokens', () => none(fontFamilies(sheets, scripts.filter(({ file }) => file !== 'src/theme.ts'))))
  // The app has no links to the web drawn as links, so the pointing hand is nowhere.
  it('never shows the pointing hand', () => none(pointerCursor(sheets)))
  it('names what a transition changes', () => none(transitionAll(sheets)))
  it('never scrolls the window as a whole', () => none(windowScroll(sheets)))
  it('asks nothing of another machine', () => none(remoteRequests([...all, ...pages])))
  it('gives every icon button a name', () => none(unnamedIconButtons(scripts)))
  it('has a permission for every window command it calls', () => none(windowPermissions(capability, scripts)))
})

describe('the window', () => {
  it('is dragged by its bar', () => {
    expect(read('shell/WindowBar.tsx')).toMatch(/<header className=.*titlebar.* data-tauri-drag-region>/)
  })

  it('has a bar on every screen that takes the whole of it', () => {
    // The frame and a session draw their own. Everything else is wrapped in a Window.
    expect(read('shell/Frame.tsx')).toContain('<WindowBar>')
    expect(read('study/PlayScreen.tsx')).toContain('<WindowBar className="playbar">')
    const app = read('shell/App.tsx')
    for (const screen of ['<VaultScreen', '<main className="screen splash">']) {
      const at = app.indexOf(screen)
      expect(at, `${screen} is in App.tsx`).toBeGreaterThan(-1)
      expect(app.slice(Math.max(0, at - 40), at), `${screen} is inside a Window`).toContain('<Window>')
    }
  })

  it('has a button for Settings in its bar', () => {
    expect(read('shell/Frame.tsx')).toMatch(/<IconButton icon="settings" label="Settings"/)
  })
})
