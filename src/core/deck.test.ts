import { describe, expect, it } from 'vitest'
import elementsDeck from '../../decks/elements/deck.json'
import elementsItems from '../../decks/elements/items.json'
import timesTablesDeck from '../../decks/times-tables/deck.json'
import { DeckError, lessonsOf, parseDeck } from './deck.ts'

const one = { id: 'jp', answers: ['Japan'], prompt: { type: 'text', src: '🇯🇵' } }

describe('parseDeck', () => {
  it('reads items listed in deck.json and fills in the defaults', () => {
    const deck = parseDeck({ id: 'flags', name: 'Flags', items: [one] })
    expect(deck).toEqual({
      id: 'flags',
      name: 'Flags',
      description: '',
      fold: true,
      mixups: 'instant',
      lessonSize: 8,
      items: [one],
    })
  })

  it('reads items from a separate items.json', () => {
    const deck = parseDeck({ id: 'flags', name: 'Flags' }, [one])
    expect(deck.items).toEqual([one])
  })

  it('keeps the optional fields of an item', () => {
    const full = { ...one, clue: 'a red disc', explain: 'The sun-mark flag.', group: 2 }
    expect(parseDeck({ id: 'flags', name: 'Flags', items: [full] }).items[0]).toEqual(full)
  })

  it('honours the set\'s own settings', () => {
    const deck = parseDeck({ id: 'x', name: 'X', fold: false, mixups: 'enter', lessonSize: 5, items: [one] })
    expect(deck).toMatchObject({ fold: false, mixups: 'enter', lessonSize: 5 })
  })

  it.each([
    ['a file that is not an object', [], /must hold an object/],
    ['a missing id', { name: 'X', items: [one] }, /"id" must be text/],
    ['a missing name', { id: 'x', items: [one] }, /deck "x": "name" must be text/],
    ['no items at all', { id: 'x', name: 'X' }, /needs "items"/],
    ['an empty item list', { id: 'x', name: 'X', items: [] }, /has no items/],
    ['a bad mixups value', { id: 'x', name: 'X', mixups: 'never', items: [one] }, /"mixups" must be/],
    ['a bad lesson size', { id: 'x', name: 'X', lessonSize: 0, items: [one] }, /"lessonSize" must be/],
    ['an unknown rule', { id: 'x', name: 'X', generate: { rule: 'primes' } }, /unknown generate.rule "primes"/],
    ['an item with no answers', { id: 'x', name: 'X', items: [{ ...one, answers: [] }] }, /item 1 \("jp"\): "answers"/],
    ['an unknown prompt type', { id: 'x', name: 'X', items: [{ ...one, prompt: { type: 'hologram', src: 'a' } }] }, /unknown prompt type "hologram"/],
    ['a prompt with no source', { id: 'x', name: 'X', items: [{ ...one, prompt: { type: 'text' } }] }, /"prompt.src" must be text/],
    ['two items with one id', { id: 'x', name: 'X', items: [one, one] }, /two items share the id "jp"/],
    ['an answer nobody could type', { id: 'x', name: 'X', items: [{ ...one, answers: ['—'] }] }, /nothing to type/],
  ])('rejects %s', (_label, raw, message) => {
    expect(() => parseDeck(raw)).toThrow(DeckError)
    expect(() => parseDeck(raw)).toThrow(message)
  })
})

describe('the times-tables set', () => {
  const deck = parseDeck(timesTablesDeck)

  it('generates all 121 products from 2 × 2 to 12 × 12', () => {
    expect(deck.items).toHaveLength(121)
    expect(deck.items[0].id).toBe('2x2')
    expect(deck.items.at(-1)?.id).toBe('12x12')
    expect(new Set(deck.items.map((item) => item.id)).size).toBe(121)
  })

  it('writes each item as a LaTeX prompt with one numeric answer', () => {
    expect(deck.items.find((item) => item.id === '7x8')).toEqual({
      id: '7x8',
      answers: ['56'],
      prompt: { type: 'latex', src: '7 \\times 8' },
      clue: '7 × 7 = 49, plus 7',
      explain: '7 × 8 = 56.',
      group: 7,
    })
    expect(deck.items.find((item) => item.id === '9x2')?.clue).toBe('9 + 9')
  })

  it('waits for Enter before calling a mix-up, since one slip lands on another product', () => {
    expect(deck.mixups).toBe('enter')
  })

  it('splits into 16 lessons of 8, the last one short', () => {
    const lessons = lessonsOf(deck)
    expect(lessons).toHaveLength(16)
    expect(lessons[0].map((item) => item.id)).toEqual(['2x2', '2x3', '2x4', '2x5', '2x6', '2x7', '2x8', '2x9'])
    expect(lessons.slice(0, 15).every((lesson) => lesson.length === 8)).toBe(true)
    expect(lessons[15]).toHaveLength(1)
  })
})

describe('the element-symbols set', () => {
  it('loads as one lesson of 8 text prompts', () => {
    const deck = parseDeck(elementsDeck, elementsItems)
    expect(deck.items).toHaveLength(8)
    expect(deck.items.every((item) => item.prompt.type === 'text')).toBe(true)
    expect(lessonsOf(deck)).toHaveLength(1)
    expect(deck.items.find((item) => item.id === 'W')?.answers).toEqual(['tungsten', 'wolfram'])
  })
})
