/**
 * Themes. The kit's theme.ts gives the base colours, the font themes and the
 * helpers. This app's own colours (the four grades and the card's margin
 * rule) are added to each theme with `withColors`. Everything else is the
 * kit's, re-exported.
 */
import {
  THEME_COLORS as KIT_COLORS,
  themeOf as kitThemeOf,
  withColors,
  isHexColor as kitIsHexColor,
  contrast as kitContrast,
  readableOn as kitReadableOn,
  colorsOf as kitColorsOf,
  fontsOf as kitFontsOf,
  showFonts as kitShowFonts,
  showTheme as kitShowTheme,
  FONT_THEMES as KIT_FONTS,
  DEFAULT_FONTS as KIT_DEFAULT_FONTS,
  type Theme as KitTheme,
  type FontTheme as KitFontTheme,
} from './lammy-kit/theme.ts'

/** The colours this app adds to the kit's. */
type Own = 'again' | 'hard' | 'good' | 'easy' | 'margin'

/** The colours a theme gives. Each becomes a CSS variable of the same name: `--ground`, `--again` and so on. */
export const THEME_COLORS = [...KIT_COLORS, 'again', 'hard', 'good', 'easy', 'margin'] as const

export type ThemeColor = (typeof THEME_COLORS)[number]

export type Theme = KitTheme<Own>

/** The kit's themes with this app's five colours added. */
export const THEMES: readonly Theme[] = withColors<Own>({
  lammy: {
    again: '#ff6b5e',
    hard: '#ff9455',
    good: '#4fd08f',
    easy: '#6db6f2',
    margin: '#f5b800',
  },
  paper: {
    again: '#c22f25',
    hard: '#a2520a',
    good: '#1c7a4b',
    easy: '#1b6aa8',
    // The margin line of an index card.
    margin: '#c7403a',
  },
  slate: {
    again: '#f07c75',
    hard: '#e3a450',
    good: '#5fcb92',
    easy: '#7db9ee',
    margin: '#ee746d',
  },
})

export const DEFAULT_THEME = THEMES[0].id

/** The theme by that id, or the default if there is none. */
export function themeOf(id: string): Theme {
  return kitThemeOf(id, THEMES)
}

/** Whether a string is a colour as a person would pick one: `#rrggbb`. */
export const isHexColor = kitIsHexColor

/** How far apart two colours are for the eye, from 1 (the same) to 21 (black on white). */
export const contrast = kitContrast

/** Text of this colour is to be read on `ground`. If it would be too faint, it is moved toward `ink` until it can be. */
export const readableOn = kitReadableOn

/**
 * A theme's colours as they go on the page. With an accent of the person's
 * own, the three accent tokens are worked out from it: the fill is the colour
 * they picked, what is written on it is whichever of black and white reads
 * better, and the accent as text is made dark or light enough to read.
 */
export function colorsOf(theme: Theme, accent: string | null = null): Record<ThemeColor, string> {
  return kitColorsOf(theme, accent)
}

export type FontTheme = KitFontTheme

export const FONT_THEMES: readonly FontTheme[] = KIT_FONTS

export const DEFAULT_FONTS = KIT_DEFAULT_FONTS

/** The font theme by that id, or the brand's if there is none. */
export const fontsOf = kitFontsOf

/** Put a font theme on the page, as CSS variables. */
export const showFonts = kitShowFonts

/** Put a theme on the page: its colours as CSS variables, and its scheme where the stylesheet and the browser look for it. */
export function showTheme(theme: Theme, accent: string | null, root: HTMLElement): void {
  kitShowTheme(theme, accent, root)
}
