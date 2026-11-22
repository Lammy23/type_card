import { describe, expect, it } from 'vitest'
import elementsDeck from '../../../decks/elements/deck.json'
import elementsItems from '../../../decks/elements/items.json'
import timesTablesDeck from '../../../decks/times-tables/deck.json'
import flagsDeck from '../../../decks/flags/deck.json'
import flagsItems from '../../../decks/flags/items.json'
import { DeckError, lessonsOf, parseDeck } from './deck.ts'
import { Matcher } from '../answers/matcher.ts'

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
      nearMiss: 'hard',
      lessonSize: 8,
      newOrder: 'set',
      items: [one],
    })
  })

  it('reads the order new items come in', () => {
    expect(parseDeck({ id: 'x', name: 'X', newOrder: 'random', items: [one] }).newOrder).toBe('random')
    expect(() => parseDeck({ id: 'x', name: 'X', newOrder: 'shuffle', items: [one] })).toThrow(/"newOrder" must be/)
  })

  it('reads which meshes a scene frames on: named ones, or every target', () => {
    const bone = (id: string, targets: string[]) => ({ id, answers: [id], prompt: { type: 'model3d', targets } })
    const items = [bone('frontal', ['frontal']), bone('parietal', ['parietal-l', 'parietal-r'])]
    expect(parseDeck({ id: 's', name: 'S', scene: { src: 'scene.glb', frame: 'targets' }, items }).scene?.frame).toEqual([
      'frontal',
      'parietal-l',
      'parietal-r',
    ])
    expect(parseDeck({ id: 's', name: 'S', scene: { src: 'scene.glb', frame: ['cranium'] }, items }).scene?.frame).toEqual(['cranium'])
    expect(parseDeck({ id: 's', name: 'S', scene: 'scene.glb', items }).scene?.frame).toBeUndefined()
    expect(() => parseDeck({ id: 's', name: 'S', scene: { src: 'scene.glb', frame: [] }, items })).toThrow(/"scene.frame" must be/)
    expect(() => parseDeck({ id: 's', name: 'S', scene: { src: 'scene.glb', frame: 'all' }, items })).toThrow(/"scene.frame" must be/)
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
    const deck = parseDeck({ id: 'x', name: 'X', fold: false, mixups: 'enter', nearMiss: 'again', lessonSize: 5, items: [one] })
    expect(deck).toMatchObject({ fold: false, mixups: 'enter', nearMiss: 'again', lessonSize: 5 })
  })

  it.each([
    ['a file that is not an object', [], /must hold an object/],
    ['a missing id', { name: 'X', items: [one] }, /"id" must be text/],
    ['a missing name', { id: 'x', items: [one] }, /deck "x": "name" must be text/],
    ['no items at all', { id: 'x', name: 'X' }, /needs "items"/],
    ['an empty item list', { id: 'x', name: 'X', items: [] }, /has no items/],
    ['a bad mixups value', { id: 'x', name: 'X', mixups: 'never', items: [one] }, /"mixups" must be/],
    ['a bad near-miss rule', { id: 'x', name: 'X', nearMiss: 'easy', items: [one] }, /"nearMiss" must be/],
    ['a bad lesson size', { id: 'x', name: 'X', lessonSize: 0, items: [one] }, /"lessonSize" must be/],
    ['an unknown rule', { id: 'x', name: 'X', generate: { rule: 'primes' } }, /unknown generate.rule "primes"/],
    ['an item with no answers', { id: 'x', name: 'X', items: [{ ...one, answers: [] }] }, /item 1 \("jp"\): "answers"/],
    ['an unknown prompt type', { id: 'x', name: 'X', items: [{ ...one, prompt: { type: 'hologram', src: 'a' } }] }, /unknown prompt type "hologram"/],
    ['a prompt with no source', { id: 'x', name: 'X', items: [{ ...one, prompt: { type: 'text' } }] }, /"prompt.src" must be text/],
    ['an image outside the set', { id: 'x', name: 'X', items: [{ ...one, prompt: { type: 'image', src: '../secret.png' } }] }, /must be a path inside the set/],
    ['an image at an absolute path', { id: 'x', name: 'X', items: [{ ...one, prompt: { type: 'image', src: 'C:/flags/jp.svg' } }] }, /must be a path inside the set/],
    ['an image on the web', { id: 'x', name: 'X', items: [{ ...one, prompt: { type: 'image', src: 'https://example.com/jp.svg' } }] }, /must be a path inside the set/],
    ['lookalikes that are not groups', { id: 'x', name: 'X', lookalikes: ['jp'], items: [one] }, /at least two item ids/],
    ['a lookalike that is not an item', { id: 'x', name: 'X', lookalikes: [['jp', 'zz']], items: [one] }, /names "zz", which is not an item/],
    ['two items with one id', { id: 'x', name: 'X', items: [one, one] }, /two items share the id "jp"/],
    ['an answer nobody could type', { id: 'x', name: 'X', items: [{ ...one, answers: ['—'] }] }, /nothing to type/],
  ])('rejects %s', (_label, raw, message) => {
    expect(() => parseDeck(raw)).toThrow(DeckError)
    expect(() => parseDeck(raw)).toThrow(message)
  })
})

describe('the times-tables set', () => {
  const deck = parseDeck(timesTablesDeck)

  it('generates all 361 products from 2 × 2 to 20 × 20', () => {
    expect(deck.items).toHaveLength(361)
    expect(deck.items[0].id).toBe('2x2')
    expect(deck.items.at(-1)?.id).toBe('20x20')
    expect(deck.items.find((item) => item.id === '17x13')?.answers).toEqual(['221'])
    expect(new Set(deck.items.map((item) => item.id)).size).toBe(361)
  })

  it('gives new items at random, not a table at a time', () => {
    expect(deck.newOrder).toBe('random')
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

  it('splits into 46 lessons of 8, the last one short', () => {
    const lessons = lessonsOf(deck)
    expect(lessons).toHaveLength(46)
    expect(lessons.slice(0, 45).every((lesson) => lesson.length === 8)).toBe(true)
    expect(lessons[45]).toHaveLength(1)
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

describe('3D prompts', () => {
  const bone = (id: string, targets: unknown, views?: unknown) => ({
    id,
    answers: [id],
    prompt: { type: 'model3d', targets, ...(views === undefined ? {} : { views }) },
  })
  const skull = (items: unknown[], scene: unknown = 'scene.glb') => ({ id: 'skull', name: 'Skull', scene, items })

  it('keeps the targets and views, and asks where the scene can be loaded from', () => {
    const deck = parseDeck(skull([bone('parietal', ['parietal-l', 'parietal-r'], ['left', 'right']), bone('vomer', ['vomer'])]), undefined, {
      asset: (relative) => `vault://skull/${relative}`,
    })
    expect(deck.scene).toEqual({ src: 'scene.glb', url: 'vault://skull/scene.glb' })
    expect(deck.items[0].prompt).toEqual({ type: 'model3d', targets: ['parietal-l', 'parietal-r'], views: ['left', 'right'] })
    expect(deck.items[1].prompt).toEqual({ type: 'model3d', targets: ['vomer'] })
  })

  it('takes the scene with how near the view may come', () => {
    const deck = parseDeck(skull([bone('vomer', ['vomer'])], { src: 'scene.glb', closest: 0.25 }))
    expect(deck.scene).toEqual({ src: 'scene.glb', closest: 0.25 })
    expect(() => parseDeck(skull([bone('vomer', ['vomer'])], { src: 'scene.glb', closest: 0 }))).toThrow(/"scene.closest" must be a number above 0/)
    expect(() => parseDeck(skull([bone('vomer', ['vomer'])], { src: '../scene.glb' }))).toThrow(/"scene" must be a path inside the set/)
  })

  it('takes a scene whose parts are shown on their own', () => {
    expect(parseDeck(skull([bone('vomer', ['vomer'])], { src: 'scene.glb', alone: true })).scene).toEqual({ src: 'scene.glb', alone: true })
    expect(parseDeck(skull([bone('vomer', ['vomer'])], { src: 'scene.glb', alone: false })).scene).toEqual({ src: 'scene.glb' })
    expect(() => parseDeck(skull([bone('vomer', ['vomer'])], { src: 'scene.glb', alone: 'yes' }))).toThrow(/"scene.alone" must be true or false/)
  })

  it('leaves the scene off a set that has none', () => {
    expect('scene' in parseDeck({ id: 'x', name: 'X', items: [{ id: 'a', answers: ['a'], prompt: { type: 'text', src: 'A' } }] })).toBe(false)
  })

  it.each([
    ['a 3D prompt in a set with no scene', { id: 'skull', name: 'Skull', items: [bone('vomer', ['vomer'])] }, /deck.json needs "scene"/],
    ['a scene outside the set', skull([bone('vomer', ['vomer'])], '../scene.glb'), /"scene" must be a path inside the set/],
    ['no targets', skull([bone('vomer', [])]), /needs "targets"/],
    ['a target that is not a name', skull([bone('vomer', [3])]), /needs "targets"/],
    ['an unknown view', skull([bone('vomer', ['vomer'], ['front'])]), /"views" must list one or two of: anterior/],
    ['three views', skull([bone('vomer', ['vomer'], ['left', 'right', 'anterior'])]), /"views" must list one or two/],
  ])('refuses %s', (_name, raw, message) => {
    expect(() => parseDeck(raw)).toThrow(message)
  })
})

describe('image prompts and lookalikes', () => {
  const image = (id: string, name: string) => ({ id, answers: [name], prompt: { type: 'image', src: `img/${id}.svg` } })
  const raw = {
    id: 'flags',
    name: 'Flags',
    lookalikes: [['td', 'ro'], ['id', 'mc']],
    items: [image('td', 'Chad'), image('ro', 'Romania'), image('id', 'Indonesia'), image('mc', 'Monaco'), image('jp', 'Japan')],
  }

  it('keeps the image path and asks where it can be loaded from', () => {
    const deck = parseDeck(raw, undefined, { asset: (path) => `vault://flags/${path}` })
    expect(deck.items[0].prompt).toEqual({ type: 'image', src: 'img/td.svg', url: 'vault://flags/img/td.svg' })
  })

  it('leaves the address out when nothing can resolve it', () => {
    expect(parseDeck(raw).items[0].prompt).toEqual({ type: 'image', src: 'img/td.svg' })
  })

  it('tells each item in a lookalike group about the others', () => {
    const deck = parseDeck(raw)
    const lookalikes = Object.fromEntries(deck.items.map((item) => [item.id, item.lookalikes]))
    expect(lookalikes).toEqual({ td: ['ro'], ro: ['td'], id: ['mc'], mc: ['id'], jp: undefined })
  })
})

describe('the flags set', () => {
  const deck = parseDeck(flagsDeck, flagsItems)
  const byId = new Map(deck.items.map((item) => [item.id, item]))
  const matcher = new Matcher(deck)

  it('has 195 countries first, then 54 territories and other flags', () => {
    expect(deck.items).toHaveLength(249)
    expect(deck.items.filter((item) => item.group === 1)).toHaveLength(195)
    expect(deck.items.slice(0, 195).every((item) => item.group === 1)).toBe(true)
    expect(deck.items.slice(195).every((item) => item.group === 2)).toBe(true)
  })

  it('shows every flag from an image inside the set', () => {
    expect(deck.items.every((item) => item.prompt.type === 'image' && item.prompt.src === `img/${item.id}.svg`)).toBe(true)
  })

  it('accepts the other names people use', () => {
    expect(matcher.check(byId.get('ci')!, 'cote d ivoire')).toEqual({ outcome: 'clean' })
    expect(matcher.check(byId.get('us')!, 'USA')).toEqual({ outcome: 'clean' })
    expect(matcher.check(byId.get('kn')!, 'st kitts & nevis')).toEqual({ outcome: 'clean' })
    expect(matcher.check(byId.get('bs')!, 'bahamas')).toEqual({ outcome: 'clean' })
    expect(matcher.check(byId.get('cz')!, 'Czech Republic')).toEqual({ outcome: 'clean' })
  })

  it('treats a flag shared by several places as one card that accepts each of them', () => {
    const norway = byId.get('no')!
    expect(norway.answers[0]).toBe('Norway')
    expect(matcher.check(norway, 'Svalbard and Jan Mayen')).toEqual({ outcome: 'clean' })
    expect(matcher.check(norway, 'bouvet island')).toEqual({ outcome: 'clean' })
    expect(norway.explain).toBe('Also the flag of Bouvet Island and Svalbard and Jan Mayen.')
  })

  it('pairs up the near twins and says what tells them apart', () => {
    expect(byId.get('td')?.lookalikes).toEqual(['ro'])
    expect(byId.get('ro')?.lookalikes).toEqual(['td'])
    expect(byId.get('id')?.lookalikes).toEqual(['mc'])
    expect(byId.get('td')?.explain).toMatch(/darker/)
    expect(matcher.live(byId.get('td')!, 'romania')).toMatchObject({ kind: 'confusion', other: { id: 'ro' } })
  })

  it('makes names that start other names wait', () => {
    expect(matcher.live(byId.get('ne')!, 'niger')).toEqual({ kind: 'match', settle: 'pause' })
    expect(matcher.live(byId.get('gn')!, 'guinea')).toEqual({ kind: 'match', settle: 'pause' })
    expect(matcher.live(byId.get('dm')!, 'dominica')).toEqual({ kind: 'match', settle: 'pause' })
    expect(matcher.live(byId.get('ng')!, 'nigeria')).toEqual({ kind: 'match', settle: 'now' })
  })

  it('never lets two different flags share an accepted name', () => {
    const owner = new Map<string, string>()
    const clashes: string[] = []
    for (const item of deck.items) {
      for (const key of matcher.keys(item)) {
        const other = owner.get(key)
        if (other && other !== item.id) clashes.push(`${key}: ${other} and ${item.id}`)
        owner.set(key, item.id)
      }
    }
    expect(clashes).toEqual([])
  })
})
