import { describe, expect, it } from 'vitest'
import { searchSettings, type FindableSection } from '../../lammy-kit/settings-search.ts'

const SECTIONS: FindableSection[] = [
  {
    id: 'typing',
    title: 'Typing',
    entries: [
      { id: 'auto-check', label: 'Auto-check', about: 'Move on the moment the answer is right.' },
      { id: 'keyboard', label: 'Show keyboard', about: 'A keyboard under the answer.', words: 'on-screen keys' },
    ],
  },
  {
    id: 'sound',
    title: 'Sound',
    entries: [
      { id: 'sound', label: 'Key sounds', about: 'A click for each key.', words: 'audio mute' },
      { id: 'streak', label: 'Streak sounds', about: 'Each clean answer in a row sounds a step higher.' },
    ],
  },
  {
    id: 'appearance',
    title: 'Appearance',
    entries: [
      { id: 'theme', label: 'Theme', about: 'The colours of the whole app.', words: 'color dark light' },
      { id: 'accent', label: 'Accent', about: 'The colour of the next thing to do.', words: 'color gold' },
    ],
  },
]

const ids = (query: string) => searchSettings(SECTIONS, query).map((found) => [found.section.id, found.entries.map((entry) => entry.id)])

describe('searching Settings', () => {
  it('finds a setting by a word in its name or in the line under it, in any case', () => {
    expect(ids('streak')).toEqual([['sound', ['streak']]])
    expect(ids('CLICK')).toEqual([['sound', ['sound']]])
  })

  it('finds a setting by its other words, such as the American spelling', () => {
    expect(ids('color')).toEqual([['appearance', ['theme', 'accent']]])
    expect(ids('mute')).toEqual([['sound', ['sound']]])
  })

  it('finds every setting in a section by the section\'s name', () => {
    expect(ids('sound')).toEqual([['sound', ['sound', 'streak']]])
  })

  it('needs every word typed, wherever each is found', () => {
    expect(ids('sound streak')).toEqual([['sound', ['streak']]])
    expect(ids('answer keyboard')).toEqual([['typing', ['keyboard']]])
    expect(ids('answer gold')).toEqual([])
  })

  it('finds parts of words, as the palette does', () => {
    expect(ids('keyb')).toEqual([['typing', ['keyboard']]])
  })

  it('keeps the panel\'s order and leaves out the sections with nothing found', () => {
    expect(ids('a').map(([section]) => section)).toEqual(['typing', 'sound', 'appearance'])
    expect(ids('dark').map(([section]) => section)).toEqual(['appearance'])
  })

  it('finds nothing when nothing is typed', () => {
    expect(ids('')).toEqual([])
    expect(ids('   ')).toEqual([])
  })
})
