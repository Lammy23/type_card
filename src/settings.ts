import { SPELLING_RULES, type SpellingRule } from './core/answers/spelling.ts'
import { resolveShortcuts, SHORTCUTS, type ShortcutId } from './shortcuts.ts'
import { NEW_PER_DAY } from './core/study/today.ts'
import { DEFAULT_FONTS, DEFAULT_THEME, FONT_THEMES, fontsOf, isHexColor, showFonts, showTheme, themeOf, THEMES } from './theme.ts'

/**
 * The choices a person makes about how the app behaves, kept on this
 * computer. They are about taste and not about what has been learned, so
 * they live beside the app and not in the vault.
 */
export interface Settings {
  /** Key clicks and the notes for a card done or missed. */
  sound: boolean
  /** Whether the note for a clean answer climbs while a streak holds. */
  streakSound: boolean
  /** How many notes of `STREAK_CLIMB` a streak climbs through before it stays put. */
  streakTop: number
  /** How fast 3D models sway: an index into `SWAY_SPEEDS`. */
  sway: number
  /** How large 3D models are drawn during play: an index into `MODEL_SIZES`. */
  modelSize: number
  /** How large pictures are drawn during play: an index into `IMAGE_SIZES`. */
  imageSize: number
  /** How large cards of words and formulas are drawn during play: an index into `TEXT_SIZES`. */
  textSize: number
  /** An on-screen keyboard under the answer line during play. */
  keyboard: boolean
  /** Move on as soon as the typed answer is right. Off, every card waits for Enter. */
  autoCheck: boolean
  /** Which short spellings every set accepts, such as St for Saint. */
  spelling: Record<SpellingRule, boolean>
  /** Shortcuts the person has reassigned. One left out keeps its fallback. */
  shortcuts: Partial<Record<ShortcutId, string>>
  /** The colours of the app: the id of one of `THEMES`. */
  theme: string
  /** An accent colour of the person's own, as `#rrggbb`, in place of the theme's. Null keeps the theme's. */
  accent: string | null
  /** The faces of the app: the id of one of `FONT_THEMES`. */
  fonts: string
  /** How many new items a day's lessons teach before another lesson stops being the next thing to do. */
  newPerDay: number
  /** How wide the sidebar is, in pixels, and whether it is showing. */
  sidebarWidth: number
  sidebarOpen: boolean
  /** How large the whole app is drawn, in percent: one of `ZOOM_LEVELS`. */
  zoom: number
  /** Ask GitHub for a newer version at each start and once a day. Off until the person turns it on. */
  checkForUpdates: boolean
}

/** The fewest and the most new items a day can be set to take. */
export const NEW_PER_DAY_RANGE = { min: 1, max: 99 } as const

/**
 * The sizes the whole app can be drawn at, in percent, as a browser zooms:
 * Ctrl+= and Ctrl+- step from one to the next.
 */
export const ZOOM_LEVELS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200] as const

/** The widths the sidebar can be dragged between, and the one it starts at and goes back to. */
export const SIDEBAR_WIDTH = { min: 168, usual: 228, max: 420 } as const

/**
 * The speeds on offer, slowest first. `seconds` is how long one swing from
 * side to side and back takes. Zero means the model keeps still.
 */
export const SWAY_SPEEDS = [
  { label: 'Still', seconds: 0 },
  { label: 'Very slow', seconds: 36 },
  { label: 'Slow', seconds: 24 },
  { label: 'Medium', seconds: 15 },
  { label: 'Fast', seconds: 9 },
] as const

/**
 * The sizes on offer for 3D models during play, smallest first. `scale` is
 * against the size models had before this was a setting, which is Medium.
 * However large, a model never takes more than the window can spare.
 */
export const MODEL_SIZES = [
  { label: 'Small', scale: 0.8 },
  { label: 'Medium', scale: 1 },
  { label: 'Large', scale: 1.25 },
  { label: 'Larger', scale: 1.5 },
  { label: 'Largest', scale: 1.8 },
] as const

/**
 * The sizes on offer for pictures during play, smallest first. `scale` is
 * against the size pictures had before this was a setting, which is Medium.
 * However large, a picture never takes more than the window can spare.
 */
export const IMAGE_SIZES = MODEL_SIZES

/**
 * The sizes on offer for cards of words, sums and formulas during play,
 * smallest first, in the same steps as pictures and models. Medium is the
 * size cards had before this was a setting.
 */
export const TEXT_SIZES = MODEL_SIZES

/**
 * How many semitones the note for a clean answer is raised at each length of
 * streak. It climbs a five-note scale, which sounds like a tune going up
 * rather than a siren. The `streakTop` setting says how far up it goes.
 */
export const STREAK_CLIMB = [0, 2, 4, 7, 9, 12, 14] as const

const KEY = 'typecard.settings'
const DEFAULTS: Settings = { sound: true, streakSound: true, streakTop: 3, sway: 2, modelSize: 1, imageSize: 1, textSize: 1, keyboard: false, autoCheck: true, spelling: { saint: true, mount: true, and: true, the: true }, shortcuts: {}, theme: DEFAULT_THEME, accent: null, fonts: DEFAULT_FONTS, newPerDay: NEW_PER_DAY, sidebarWidth: SIDEBAR_WIDTH.usual, sidebarOpen: true, zoom: 100, checkForUpdates: false }

const listeners = new Set<() => void>()
let current = load()

function load(): Settings {
  const settings = { ...DEFAULTS }
  try {
    // The sound switch had a key of its own before there were settings.
    if (localStorage.getItem('typecard.sound') === 'off') settings.sound = false
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<keyof Settings, unknown>>
    if (typeof saved.sound === 'boolean') settings.sound = saved.sound
    if (typeof saved.autoCheck === 'boolean') settings.autoCheck = saved.autoCheck
    if (saved.shortcuts && typeof saved.shortcuts === 'object') {
      const chosen = saved.shortcuts as Partial<Record<ShortcutId, unknown>>
      settings.shortcuts = {}
      for (const shortcut of SHORTCUTS) {
        const chord = chosen[shortcut.id]
        if (typeof chord === 'string' && chord) settings.shortcuts[shortcut.id] = chord
      }
    }
    if (saved.spelling && typeof saved.spelling === 'object') {
      const chosen = saved.spelling as Partial<Record<SpellingRule, unknown>>
      settings.spelling = { ...DEFAULTS.spelling }
      for (const rule of SPELLING_RULES) {
        if (typeof chosen[rule.id] === 'boolean') settings.spelling[rule.id] = chosen[rule.id] as boolean
      }
    }
    if (typeof saved.streakSound === 'boolean') settings.streakSound = saved.streakSound
    if (typeof saved.streakTop === 'number' && Number.isInteger(saved.streakTop) && saved.streakTop >= 2 && saved.streakTop <= STREAK_CLIMB.length) {
      settings.streakTop = saved.streakTop
    }
    if (typeof saved.keyboard === 'boolean') settings.keyboard = saved.keyboard
    if (typeof saved.modelSize === 'number' && Number.isInteger(saved.modelSize) && saved.modelSize >= 0 && saved.modelSize < MODEL_SIZES.length) {
      settings.modelSize = saved.modelSize
    }
    if (typeof saved.imageSize === 'number' && Number.isInteger(saved.imageSize) && saved.imageSize >= 0 && saved.imageSize < IMAGE_SIZES.length) {
      settings.imageSize = saved.imageSize
    }
    if (typeof saved.textSize === 'number' && Number.isInteger(saved.textSize) && saved.textSize >= 0 && saved.textSize < TEXT_SIZES.length) {
      settings.textSize = saved.textSize
    }
    if (typeof saved.theme === 'string' && THEMES.some((theme) => theme.id === saved.theme)) settings.theme = saved.theme
    if (isHexColor(saved.accent)) settings.accent = saved.accent.toLowerCase()
    if (typeof saved.fonts === 'string' && FONT_THEMES.some((fonts) => fonts.id === saved.fonts)) settings.fonts = saved.fonts
    if (typeof saved.newPerDay === 'number' && Number.isInteger(saved.newPerDay) && saved.newPerDay >= NEW_PER_DAY_RANGE.min && saved.newPerDay <= NEW_PER_DAY_RANGE.max) {
      settings.newPerDay = saved.newPerDay
    }
    if (typeof saved.sidebarWidth === 'number' && saved.sidebarWidth >= SIDEBAR_WIDTH.min && saved.sidebarWidth <= SIDEBAR_WIDTH.max) {
      settings.sidebarWidth = Math.round(saved.sidebarWidth)
    }
    if (typeof saved.sidebarOpen === 'boolean') settings.sidebarOpen = saved.sidebarOpen
    if (typeof saved.checkForUpdates === 'boolean') settings.checkForUpdates = saved.checkForUpdates
    if (ZOOM_LEVELS.some((level) => level === saved.zoom)) settings.zoom = saved.zoom as number
    if (typeof saved.sway === 'number' && Number.isInteger(saved.sway) && saved.sway >= 0 && saved.sway < SWAY_SPEEDS.length) {
      settings.sway = saved.sway
    }
  } catch {
    // No storage, or a damaged copy: the defaults will do.
  }
  return settings
}

export function getSettings(): Settings {
  return current
}

export function updateSettings(change: Partial<Settings>): void {
  current = { ...current, ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
    localStorage.removeItem('typecard.sound')
  } catch {
    // Without storage the choice lasts until the app is closed.
  }
  for (const listener of listeners) listener()
}

/** Be told when a setting changes. Returns the way to stop being told. */
export function onSettingsChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether the app looks as the brand made it: its theme, its accent and its fonts. */
export function isBrandLook(settings: Settings = current): boolean {
  return settings.theme === DEFAULT_THEME && settings.accent === null && settings.fonts === DEFAULT_FONTS
}

/** Put the app back to the brand's colours and fonts. Nothing else is touched. */
export function resetLook(): void {
  updateSettings({ theme: DEFAULT_THEME, accent: null, fonts: DEFAULT_FONTS })
}

/** Every shortcut's chord as it stands now. */
export function shortcuts(): Record<ShortcutId, string> {
  return resolveShortcuts(current.shortcuts)
}

/** The short spellings that are switched on, for the matcher. */
export function spellingRules(): ReadonlySet<SpellingRule> {
  return new Set(SPELLING_RULES.filter((rule) => current.spelling[rule.id]).map((rule) => rule.id))
}

/** How much larger than Medium 3D models are drawn. */
export function modelScale(): number {
  return MODEL_SIZES[current.modelSize]?.scale ?? 1
}

/** How much larger than Medium pictures are drawn. */
export function imageScale(): number {
  return IMAGE_SIZES[current.imageSize]?.scale ?? 1
}

/** How much larger than Medium cards of words and formulas are drawn. */
export function textScale(): number {
  return TEXT_SIZES[current.textSize]?.scale ?? 1
}

/**
 * Put the settings that are about how the page looks onto the page itself,
 * as CSS variables, now and whenever they change. It is called before the
 * first screen is drawn, so the app never shows for a moment in another
 * theme than the one chosen.
 */
export function showSettingsOnPage(root: HTMLElement = document.documentElement): () => void {
  const apply = () => {
    root.style.setProperty('--model-scale', String(modelScale()))
    root.style.setProperty('--image-scale', String(imageScale()))
    root.style.setProperty('--text-scale', String(textScale()))
    showTheme(themeOf(current.theme), current.accent, root)
    showFonts(fontsOf(current.fonts), root)
  }
  apply()
  return onSettingsChange(apply)
}

/** Seconds for one full sway of a 3D model, or 0 when models are to keep still. */
export function swaySeconds(): number {
  return SWAY_SPEEDS[current.sway]?.seconds ?? 0
}
