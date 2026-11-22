// This program's own copy of the house-rule checks, originally from the Lammy 10K kit's checks/checks.ts. The rules are in the lammy-10k skill (.skills/lammy-10k/SKILL.md).
/**
 * The Lammy 10K house rules that can be read off the source, as checks a
 * program's tests run. Each one is easy to break without noticing: one
 * `cursor: pointer`, one hex value in a new rule, one window command with no
 * permission. Each takes the files as text, so it needs nothing but the
 * program's own test runner, and gives back every place a rule is broken.
 *
 * The rules themselves are written down in the lammy-10k skill.
 */

/** A file, by the path the program names it with, and its text. */
export interface Source {
  file: string
  text: string
}

/** One place a rule is broken. */
export interface Problem {
  file: string
  line: number
  rule: string
  text: string
}

/** Problems as lines a test failure can show: `file:line  rule: text`. */
export function listProblems(problems: readonly Problem[]): string[] {
  return problems.map((problem) => `${problem.file}:${problem.line}  ${problem.rule}: ${problem.text.trim()}`)
}

function lineAt(text: string, index: number): number {
  let line = 1
  for (let at = text.indexOf('\n'); at !== -1 && at < index; at = text.indexOf('\n', at + 1)) line++
  return line
}

/** Each declaration of a stylesheet, with the selector of the rule it is in, its property and its value. */
interface Declaration {
  line: number
  selector: string
  property: string
  value: string
  text: string
}

function declarations(css: string): Declaration[] {
  const found: Declaration[] = []
  // Comments are blanked, not removed, so line numbers stay true.
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
  const selectors: string[] = []
  let start = 0
  for (let i = 0; i < plain.length; i++) {
    const char = plain[i]
    if (char === '{') {
      selectors.push(plain.slice(start, i).trim())
      start = i + 1
    } else if (char === ';' || char === '}') {
      const body = plain.slice(start, i)
      const colon = body.indexOf(':')
      const property = body.slice(0, Math.max(0, colon)).trim()
      if (colon > 0 && selectors.length > 0 && /^-?[a-z-]+$/i.test(property)) {
        found.push({ line: lineAt(plain, start + (body.length - body.trimStart().length)), selector: selectors.at(-1)!, property, value: body.slice(colon + 1).trim(), text: body.trim() })
      }
      if (char === '}') selectors.pop()
      start = i + 1
    }
  }
  return found
}

const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/i

/**
 * Colour is named only in theme tokens: a custom property (`--ground: #0e0e10`)
 * in a rule for `:root` or a theme. Anything else uses `var(--…)` or works a
 * colour out from tokens with `color-mix`. `allow` lets one line through that
 * is not a colour of the program's, such as the black of a mask.
 */
export function literalColours(sheets: readonly Source[], allow: readonly RegExp[] = []): Problem[] {
  const problems: Problem[] = []
  for (const { file, text } of sheets) {
    for (const declaration of declarations(text)) {
      if (!COLOUR.test(declaration.value)) continue
      const token = declaration.property.startsWith('--') && /^(:root|html)\b|\[data-theme/.test(declaration.selector)
      if (token || allow.some((pattern) => pattern.test(declaration.text))) continue
      problems.push({ file, line: declaration.line, rule: 'a colour outside the theme tokens', text: `${declaration.selector} { ${declaration.text} }` })
    }
  }
  return problems
}

/** Whether the line at this place in a script is a comment, where a colour or a pattern may be talked about. */
function inComment(text: string, index: number): boolean {
  const start = text.lastIndexOf('\n', index) + 1
  return /^\s*(\/\/|\/\*|\*)/.test(text.slice(start, index + 1))
}

/**
 * A component never writes a colour: no `'#0e0e10'`, no `rgb(…)` in a script.
 * Leave out the files that are the theme itself, where colours are data.
 */
export function componentColours(components: readonly Source[]): Problem[] {
  const problems: Problem[] = []
  for (const { file, text } of components) {
    for (const match of text.matchAll(/['"`]#[0-9a-f]{3,8}['"`]|\brgba?\(/gi)) {
      if (inComment(text, match.index)) continue
      problems.push({ file, line: lineAt(text, match.index), rule: 'a colour written into a component', text: match[0] })
    }
  }
  return problems
}

/**
 * The pointing hand is for links to the web and nothing else. `links` matches
 * the selectors of the rules that draw such links, if the program has any.
 */
export function pointerCursor(sheets: readonly Source[], links?: RegExp): Problem[] {
  const problems: Problem[] = []
  for (const { file, text } of sheets) {
    for (const declaration of declarations(text)) {
      if (declaration.property !== 'cursor' || !/\bpointer\b/.test(declaration.value)) continue
      if (links?.test(declaration.selector)) continue
      problems.push({ file, line: declaration.line, rule: 'the pointing hand on something that is not a link', text: `${declaration.selector} { ${declaration.text} }` })
    }
  }
  return problems
}

/** A font is named only in font tokens: everything else uses `var(--font-…)`, or inherits. */
export function fontFamilies(sheets: readonly Source[], components: readonly Source[] = []): Problem[] {
  const problems: Problem[] = []
  for (const { file, text } of sheets) {
    for (const declaration of declarations(text)) {
      if (declaration.property !== 'font-family' && declaration.property !== 'font') continue
      if (/var\(--font-/.test(declaration.value) || /^(inherit|initial|unset|revert)$/.test(declaration.value)) continue
      problems.push({ file, line: declaration.line, rule: 'a font named outside the font tokens', text: `${declaration.selector} { ${declaration.text} }` })
    }
  }
  for (const { file, text } of components) {
    for (const match of text.matchAll(/fontFamily:\s*['"`][^'"`]*['"`]/g)) {
      if (match[0].includes('var(--font-') || inComment(text, match.index)) continue
      problems.push({ file, line: lineAt(text, match.index), rule: 'a font written into a component', text: match[0] })
    }
  }
  return problems
}

/** A transition names what it changes. `transition: all` animates whatever happens to change, layout too. */
export function transitionAll(sheets: readonly Source[]): Problem[] {
  const problems: Problem[] = []
  for (const { file, text } of sheets) {
    for (const declaration of declarations(text)) {
      if ((declaration.property === 'transition' || declaration.property === 'transition-property') && /(^|,\s*)all\b/.test(declaration.value)) {
        problems.push({ file, line: declaration.line, rule: 'transition: all', text: `${declaration.selector} { ${declaration.text} }` })
      }
    }
  }
  return problems
}

/** The window never scrolls as a whole, and never bounces: some rule for `html` and `body` hides overflow and stops overscroll. */
export function windowScroll(sheets: readonly Source[]): Problem[] {
  const both = sheets.flatMap(({ file, text }) => declarations(text).filter((each) => /\bhtml\b/.test(each.selector) && /\bbody\b/.test(each.selector)).map((each) => ({ file, ...each })))
  const has = (property: string, value: RegExp) => both.some((each) => each.property === property && value.test(each.value))
  const problems: Problem[] = []
  const file = sheets[0]?.file ?? 'the stylesheets'
  if (!has('overflow', /^hidden$/)) problems.push({ file, line: 1, rule: 'the window can scroll as a whole', text: 'no rule for html and body has overflow: hidden' })
  if (!has('overscroll-behavior', /^none$/)) problems.push({ file, line: 1, rule: 'the window bounces', text: 'no rule for html and body has overscroll-behavior: none' })
  return problems
}

const LOCAL = /^(https?|wss?):\/\/(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)([:/]|$)/i
const URL_IN = /(?:https?|wss?):\/\/[^\s'"`)>]+/gi

/**
 * No request leaves the machine. A request is a fetch, a socket, an event
 * stream, a picture or script loaded from an address, a stylesheet imported
 * from one. A link to the web is not a request: it opens in the browser.
 */
export function remoteRequests(sources: readonly Source[]): Problem[] {
  const problems: Problem[] = []
  const asks = /\bfetch\(|\bnew (WebSocket|EventSource)\(|XMLHttpRequest|@import|\burl\(|<(link|script|img|iframe|source|video|audio)\b|\bsrc=/
  for (const { file, text } of sources) {
    const lines = text.split('\n')
    lines.forEach((line, index) => {
      if (!asks.test(line)) return
      for (const match of line.matchAll(URL_IN)) {
        if (LOCAL.test(match[0])) continue
        // A link opens in the browser, so its address is not a request.
        if (/<a\b[^>]*href=/.test(line) && !/<(link|script|img)\b/.test(line)) continue
        problems.push({ file, line: index + 1, rule: 'a request to another machine', text: match[0] })
      }
    })
  }
  return problems
}

/** A button that shows only an icon has a name: an `aria-label` the screen reader says and the pointer shows. */
export function unnamedIconButtons(components: readonly Source[]): Problem[] {
  const problems: Problem[] = []
  for (const { file, text } of components) {
    for (const match of text.matchAll(/<(?:button|Button)\b([^>]*)>\s*(<svg\b[\s\S]*?<\/svg>|<Icon\b[^>]*\/>)\s*<\/(?:button|Button)>/g)) {
      if (/\baria-label(ledby)?=/.test(match[1])) continue
      problems.push({ file, line: lineAt(text, match.index), rule: 'an icon button with no name', text: match[0].split('\n')[0] })
    }
  }
  return problems
}

/** Window commands the page can call, and the permission each needs. */
const WINDOW_COMMANDS: readonly [RegExp, string][] = [
  [/\.onCloseRequested\(/, 'core:window:allow-destroy'],
  [/\.destroy\(\)/, 'core:window:allow-destroy'],
  [/\.close\(\)/, 'core:window:allow-close'],
  [/\.minimize\(\)/, 'core:window:allow-minimize'],
  [/\.unminimize\(\)/, 'core:window:allow-unminimize'],
  [/\.maximize\(\)/, 'core:window:allow-maximize'],
  [/\.unmaximize\(\)/, 'core:window:allow-unmaximize'],
  [/\.toggleMaximize\(\)/, 'core:window:allow-toggle-maximize'],
  [/\.startDragging\(\)/, 'core:window:allow-start-dragging'],
  [/\.show\(\)/, 'core:window:allow-show'],
  [/\.hide\(\)/, 'core:window:allow-hide'],
  [/\.setFocus\(\)/, 'core:window:allow-set-focus'],
  [/\.setBackgroundColor\(/, 'core:window:allow-set-background-color'],
  [/\.setAlwaysOnTop\(/, 'core:window:allow-set-always-on-top'],
  [/\.setSize\(/, 'core:window:allow-set-size'],
  [/\.setPosition\(/, 'core:window:allow-set-position'],
  [/\.setTitle\(/, 'core:window:allow-set-title'],
  [/\.setZoom\(/, 'core:webview:allow-set-webview-zoom'],
]

/**
 * Every window command a window's page calls has its permission in that
 * window's capability. A command with none is refused without a word, so the
 * button that calls it does nothing. `sources` are the files that run in the
 * window, and `capability` the text of its file in `src-tauri/capabilities`.
 */
export function windowPermissions(capability: Source, sources: readonly Source[]): Problem[] {
  let granted: string[]
  try {
    const parsed = JSON.parse(capability.text) as { permissions?: (string | { identifier: string })[] }
    granted = (parsed.permissions ?? []).map((each) => (typeof each === 'string' ? each : each.identifier))
  } catch {
    return [{ file: capability.file, line: 1, rule: 'a capability that cannot be read', text: 'not JSON' }]
  }
  const problems: Problem[] = []
  const seen = new Set<string>()
  const need = (permission: string, file: string, line: number, why: string) => {
    if (granted.includes(permission) || granted.includes('core:window:default-all') || seen.has(permission)) return
    seen.add(permission)
    problems.push({ file, line, rule: `${permission} is missing from ${capability.file}`, text: why })
  }
  for (const { file, text } of sources) {
    if (text.includes('data-tauri-drag-region')) need('core:window:allow-start-dragging', file, lineAt(text, text.indexOf('data-tauri-drag-region')), 'data-tauri-drag-region')
    if (!/@tauri-apps\/api\/(window|webviewWindow|webview)['"]/.test(text)) continue
    for (const [call, permission] of WINDOW_COMMANDS) {
      const match = call.exec(text)
      if (match) need(permission, file, lineAt(text, match.index), match[0])
    }
  }
  return problems
}
