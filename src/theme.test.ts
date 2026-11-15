import { describe, expect, it } from 'vitest'
import { colorsOf, contrast, DEFAULT_FONTS, DEFAULT_THEME, FONT_THEMES, fontsOf, isHexColor, readableOn, THEME_COLORS, themeOf, THEMES } from './theme.ts'

describe('themes', () => {
  it('has the brand theme first, as the default', () => {
    expect(DEFAULT_THEME).toBe('lammy')
    expect(themeOf('lammy').colors).toMatchObject({ ground: '#0e0e10', ink: '#ffffff', accent: '#f5b800' })
    expect(themeOf('no such theme').id).toBe('lammy')
  })

  it.each(THEMES.map((theme) => [theme.name, theme] as const))('%s gives every colour, as a hex value', (_, theme) => {
    expect(Object.keys(theme.colors).sort()).toEqual([...THEME_COLORS].sort())
    for (const value of Object.values(theme.colors)) expect(isHexColor(value)).toBe(true)
  })

  it.each(THEMES.map((theme) => [theme.name, theme] as const))('%s can be read', (_, { colors }) => {
    for (const surface of [colors.ground, colors.chrome, colors.raised]) {
      expect(contrast(colors.ink, surface)).toBeGreaterThanOrEqual(7)
      expect(contrast(colors['ink-soft'], surface)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(colors['accent-ink'], surface)).toBeGreaterThanOrEqual(4.5)
      for (const grade of [colors.again, colors.hard, colors.good, colors.easy]) expect(contrast(grade, surface)).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(colors['on-accent'], colors.accent)).toBeGreaterThanOrEqual(4.5)
  })

  it('has ids that are all different', () => {
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(THEMES.length)
  })
})

describe('font themes', () => {
  it('has the brand pair first, as the default', () => {
    expect(DEFAULT_FONTS).toBe('lammy')
    expect(fontsOf('lammy').display).toContain('Bebas Neue')
    expect(fontsOf('lammy').body).toContain('Montserrat')
    expect(fontsOf('no such fonts').id).toBe('lammy')
  })

  it('offers at least two others, each with an id and a name of its own', () => {
    expect(FONT_THEMES.length).toBeGreaterThanOrEqual(3)
    expect(new Set(FONT_THEMES.map((fonts) => fonts.id)).size).toBe(FONT_THEMES.length)
    expect(new Set(FONT_THEMES.map((fonts) => fonts.name)).size).toBe(FONT_THEMES.length)
  })

  it('uses only faces that ship inside the app, with a system face to fall back on', () => {
    // main.tsx imports each of these from a package. Anything else would have to be fetched.
    const bundled = ['Bebas Neue', 'Montserrat Variable', 'JetBrains Mono Variable', 'Space Grotesk Variable', 'Inter Variable', 'Literata Variable']
    for (const fonts of FONT_THEMES) {
      for (const list of [fonts.display, fonts.body, fonts.mono]) {
        const first = list.split(',')[0].trim().replace(/'/g, '')
        expect(bundled, `${fonts.name} asks for ${first}`).toContain(first)
        expect(list.split(',').length).toBeGreaterThan(1)
      }
      expect(fonts.scale).toBeGreaterThan(0.5)
      expect(fonts.scale).toBeLessThanOrEqual(1)
    }
  })
})

describe('an accent of the person\'s own', () => {
  it('leaves the theme alone when there is none, or it is not a colour', () => {
    const theme = themeOf('paper')
    expect(colorsOf(theme)).toBe(theme.colors)
    expect(colorsOf(theme, 'gold')).toBe(theme.colors)
  })

  it('fills with the colour picked and writes on it in black or white', () => {
    expect(colorsOf(themeOf('lammy'), '#1f3fa8')).toMatchObject({ accent: '#1f3fa8', 'on-accent': '#ffffff' })
    expect(colorsOf(themeOf('lammy'), '#9be37a')).toMatchObject({ accent: '#9be37a', 'on-accent': '#0e0e10' })
  })

  it('keeps the accent readable as text on every theme, whatever is picked', () => {
    for (const theme of THEMES) {
      for (const accent of ['#000000', '#ffffff', '#f5b800', '#1f3fa8', '#ff00ff', '#777777']) {
        const colors = colorsOf(theme, accent)
        expect(contrast(colors['accent-ink'], theme.colors.ground), `${accent} on ${theme.name}`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(colors['on-accent'], colors.accent)).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('moves the card\'s rule with the accent only where the rule was the accent', () => {
    expect(colorsOf(themeOf('lammy'), '#1f3fa8').margin).toBe('#1f3fa8')
    expect(colorsOf(themeOf('paper'), '#1f3fa8').margin).toBe(themeOf('paper').colors.margin)
  })

  it('leaves a colour that already reads as it is', () => {
    expect(readableOn('#f5b800', '#0e0e10', '#ffffff')).toBe('#f5b800')
    expect(readableOn('#f5b800', '#ffffff', '#0e0e10')).not.toBe('#f5b800')
  })
})
