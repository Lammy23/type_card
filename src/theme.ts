/**
 * Themes. A theme is a plain object: a name, whether it is dark or light, and
 * one colour for each of the names in `THEME_COLORS`. Adding a theme means
 * adding an object to `THEMES`. No component and no stylesheet has to change:
 * every colour in the app is one of these tokens or is worked out from them
 * in `app/styles.css`.
 *
 * The first theme is the brand's, and the default: Lammy 10K's near-black,
 * white and gold.
 */

/** The colours a theme gives. Each becomes a CSS variable of the same name: `--ground`, `--ink-soft` and so on. */
export const THEME_COLORS = [
  /** The window's own colour: the pane, a session, most of what is on screen. */
  'ground',
  /** The parts that stay put around the content: titlebar, sidebar, status bar. */
  'chrome',
  /** What sits above the ground: the typing card, a panel, a text field. */
  'raised',
  'ink',
  /** Text that should not draw the eye. */
  'ink-soft',
  /** A hairline, and a stronger one for the edge of a control. */
  'rule',
  'rule-strong',
  /** The accent as a fill, and what is written on it. */
  'accent',
  'on-accent',
  /** The accent as text, a thin line or the focus ring. On a light ground it has to be darker than the fill. */
  'accent-ink',
  /** The four grades, worst to best. */
  'again',
  'hard',
  'good',
  'easy',
  /** The rule along the top of the typing card. */
  'margin',
] as const

export type ThemeColor = (typeof THEME_COLORS)[number]

export interface Theme {
  id: string
  name: string
  scheme: 'dark' | 'light'
  colors: Record<ThemeColor, string>
}

export const THEMES: readonly Theme[] = [
  {
    id: 'lammy',
    name: 'Lammy 10K',
    scheme: 'dark',
    colors: {
      ground: '#0e0e10',
      chrome: '#141416',
      raised: '#1a1a1d',
      ink: '#ffffff',
      'ink-soft': '#a3a3ab',
      rule: '#25252a',
      'rule-strong': '#3a3a41',
      accent: '#f5b800',
      'on-accent': '#0e0e10',
      'accent-ink': '#f5b800',
      again: '#ff6b5e',
      hard: '#ff9455',
      good: '#4fd08f',
      easy: '#6db6f2',
      margin: '#f5b800',
    },
  },
  {
    id: 'paper',
    name: 'Paper',
    scheme: 'light',
    colors: {
      ground: '#ffffff',
      chrome: '#f3f3f4',
      raised: '#ffffff',
      ink: '#0e0e10',
      'ink-soft': '#5c5c66',
      rule: '#e2e2e6',
      'rule-strong': '#c4c4cb',
      accent: '#f5b800',
      'on-accent': '#0e0e10',
      'accent-ink': '#855f00',
      again: '#c22f25',
      hard: '#a2520a',
      good: '#1c7a4b',
      easy: '#1b6aa8',
      // The margin line of an index card.
      margin: '#c7403a',
    },
  },
  {
    // The colours the app had before the brand's: a blue-grey night.
    id: 'slate',
    name: 'Slate',
    scheme: 'dark',
    colors: {
      ground: '#131820',
      chrome: '#0f1319',
      raised: '#1a212c',
      ink: '#e5eaf1',
      'ink-soft': '#98a5b6',
      rule: '#252f3f',
      'rule-strong': '#3b4960',
      accent: '#8daeff',
      'on-accent': '#0e1420',
      'accent-ink': '#8daeff',
      again: '#f07c75',
      hard: '#e3a450',
      good: '#5fcb92',
      easy: '#7db9ee',
      margin: '#ee746d',
    },
  },
]

export const DEFAULT_THEME = THEMES[0].id

/** The theme by that id, or the default if there is none. */
export function themeOf(id: string): Theme {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0]
}

/** Whether a string is a colour as a person would pick one: `#rrggbb`. */
export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

type Rgb = [number, number, number]

function rgbOf(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function hexOf(rgb: Rgb): string {
  return `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string): number {
  const [r, g, b] = rgbOf(hex).map((part) => {
    const share = part / 255
    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** How far apart two colours are for the eye, from 1 (the same) to 21 (black on white). */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** `share` of the way from one colour to another. */
function mix(from: string, to: string, share: number): string {
  const a = rgbOf(from)
  const b = rgbOf(to)
  return hexOf([0, 1, 2].map((at) => a[at] + (b[at] - a[at]) * share) as Rgb)
}

/** Text of this colour is to be read on `ground`. If it would be too faint, it is moved toward `ink` until it can be. */
export function readableOn(color: string, ground: string, ink: string, least = 4.5): string {
  for (let step = 0; step <= 20; step++) {
    const tried = mix(color, ink, step / 20)
    if (contrast(tried, ground) >= least) return tried
  }
  return ink
}

/**
 * What to write in on a fill of this colour: the brand's black or white,
 * whichever reads better. On a few middling colours neither quite reads, and
 * there it is pure black or white, one of which always does.
 */
function inkOn(fill: string): string {
  const brand = contrast(fill, '#0e0e10') >= contrast(fill, '#ffffff') ? '#0e0e10' : '#ffffff'
  if (contrast(fill, brand) >= 4.5) return brand
  return contrast(fill, '#000000') >= contrast(fill, '#ffffff') ? '#000000' : '#ffffff'
}

/**
 * A theme's colours as they go on the page. With an accent of the person's
 * own, the three accent tokens are worked out from it: the fill is the colour
 * they picked, what is written on it is whichever of black and white reads
 * better, and the accent as text is made dark or light enough to read.
 */
export function colorsOf(theme: Theme, accent: string | null = null): Record<ThemeColor, string> {
  if (!isHexColor(accent)) return theme.colors
  const { ground, ink } = theme.colors
  return {
    ...theme.colors,
    accent,
    'on-accent': inkOn(accent),
    'accent-ink': readableOn(accent, ground, ink),
    // A card whose rule was the accent keeps it so.
    margin: theme.colors.margin === theme.colors.accent ? accent : theme.colors.margin,
  }
}

/**
 * Fonts are themes as well, chosen apart from the colours. A font theme is a
 * display face for names and moments, a text face for everything read, and a
 * mono face for the answer line, with how the display face is to be set: it
 * is drawn at sizes that suit the brand's tall, narrow capitals, and a face
 * of ordinary width has to be smaller and heavier to sit in the same places.
 *
 * Every face named here ships inside the app (see main.tsx). None is fetched.
 */
export interface FontTheme {
  id: string
  name: string
  /** CSS font-family lists. */
  display: string
  body: string
  mono: string
  /** The display face's weight, its size against the brand's (1), its letter-spacing and its line height. */
  weight: number
  scale: number
  tracking: string
  leading: number
  /** How far down the app's name is moved in the window's bar, in pixels, for a face that sits high in its line. */
  nudge: number
}

const MONO = "'JetBrains Mono Variable', 'Cascadia Code', Consolas, monospace"
const SANS = "'Segoe UI', system-ui, sans-serif"

export const FONT_THEMES: readonly FontTheme[] = [
  {
    // The brand's own pair, as on everything of Lammy 10K's.
    id: 'lammy',
    name: 'Lammy 10K',
    display: "'Bebas Neue', 'Arial Narrow', Impact, sans-serif",
    body: `'Montserrat Variable', ${SANS}`,
    mono: MONO,
    weight: 400,
    scale: 1,
    tracking: '0.02em',
    leading: 0.95,
    nudge: 2,
  },
  {
    // The faces the app had before the brand's.
    id: 'classic',
    name: 'Classic',
    display: `'Space Grotesk Variable', ${SANS}`,
    body: `'Inter Variable', ${SANS}`,
    mono: MONO,
    weight: 600,
    scale: 0.76,
    tracking: '-0.015em',
    leading: 1.1,
    nudge: 0,
  },
  {
    // One serif throughout, made for reading at length.
    id: 'book',
    name: 'Book',
    display: "'Literata Variable', Georgia, serif",
    body: "'Literata Variable', Georgia, serif",
    mono: MONO,
    weight: 600,
    scale: 0.76,
    tracking: '-0.01em',
    leading: 1.12,
    nudge: 0,
  },
  {
    // The answer line's face for all of it, like a terminal.
    id: 'mono',
    name: 'Mono',
    display: MONO,
    body: MONO,
    mono: MONO,
    weight: 700,
    scale: 0.66,
    tracking: '-0.02em',
    leading: 1.12,
    nudge: 0,
  },
]

export const DEFAULT_FONTS = FONT_THEMES[0].id

/** The font theme by that id, or the brand's if there is none. */
export function fontsOf(id: string): FontTheme {
  return FONT_THEMES.find((fonts) => fonts.id === id) ?? FONT_THEMES[0]
}

/** Put a font theme on the page, as CSS variables. */
export function showFonts(fonts: FontTheme, root: HTMLElement): void {
  root.style.setProperty('--font-display', fonts.display)
  root.style.setProperty('--font-body', fonts.body)
  root.style.setProperty('--font-mono', fonts.mono)
  root.style.setProperty('--display-weight', String(fonts.weight))
  root.style.setProperty('--display-scale', String(fonts.scale))
  root.style.setProperty('--display-tracking', fonts.tracking)
  root.style.setProperty('--display-leading', String(fonts.leading))
  root.style.setProperty('--display-nudge', `${fonts.nudge}px`)
  root.dataset.fonts = fonts.id
}

/** Put a theme on the page: its colours as CSS variables, and its scheme where the stylesheet and the browser look for it. */
export function showTheme(theme: Theme, accent: string | null, root: HTMLElement): void {
  for (const [name, value] of Object.entries(colorsOf(theme, accent))) root.style.setProperty(`--${name}`, value)
  root.dataset.theme = theme.id
  root.dataset.scheme = theme.scheme
  // Scrollbars, form controls and the page behind everything follow this.
  root.style.colorScheme = theme.scheme
  root.ownerDocument.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme.scheme)
}
