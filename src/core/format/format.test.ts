import { Ajv } from 'ajv'
import { describe, expect, it } from 'vitest'
import { parseDeck } from '../sets/deck.ts'
import { CARD_FIELDS, DECK_FIELDS, GENERATE_FIELDS, ITEM_FIELDS, PROMPT_KINDS, SCENE_FIELDS, deckSchema, itemsSchema, type Schema } from './format.ts'
import { formatReference } from './reference.ts'

/**
 * Holds the written format to the loader. For every field in the lists, a
 * range of values is tried, and the schema and the loader must agree on each
 * one. A field added to one and not the other fails here.
 */

/** The schema without its refusal of unknown fields, which the loader lets through and the checker warns about. */
function lenient(schema: Schema): Schema {
  return JSON.parse(JSON.stringify(schema, (key, value: unknown) => (key === 'additionalProperties' && value === false ? undefined : value))) as Schema
}

const ajv = new Ajv({ allErrors: true })
const strictDeck = ajv.compile(deckSchema())
const strictItems = ajv.compile(itemsSchema())
const looseDeck = ajv.compile(lenient(deckSchema()))

const loads = (deck: unknown, items?: unknown): boolean => {
  try {
    parseDeck(deck, items)
    return true
  } catch {
    return false
  }
}

const item = (id: string, answer: string) => ({ id, answers: [answer], prompt: { type: 'text', src: id.toUpperCase() } })
const base = () => ({ id: 'base', name: 'Base', scene: 'scene.glb', items: [item('a', 'one'), item('b', 'two')] })

/** Values of every kind a field might be given, right and wrong. */
const POOL: unknown[] = [
  null, true, false, 0, 1, -1, 0.5, 1.5, 7,
  '', ' ', 'x', 'scene.glb', 'img/a.svg', '../a.svg', '/a.svg', 'a//b', 'a\\b', 'c:/a', './a', 'a/ /b',
  'instant', 'enter', 'hard', 'again', 'set', 'random', 'targets', 'times-tables', 'anterior',
  [], [''], ['x'], ['x', 'y', 'z'], ['anterior'], ['anterior', 'left'], ['anterior', 'left', 'right'], ['up'], [1],
  [['a', 'b']], [['a']], [[]], [item('q', 'three')], [{ id: 'q' }],
  {}, { src: 'scene.glb' }, { src: '../x.glb' }, { rule: 'times-tables' }, { rule: 'other' },
  { type: 'text', src: 'x' }, { type: 'text', src: '' }, { type: 'text' }, { type: 'latex', src: 'x^2' },
  { type: 'image', src: 'img/a.svg' }, { type: 'image', src: '../a.svg' }, { type: 'image', src: ' ' },
  { type: 'model3d', targets: ['m'] }, { type: 'model3d', targets: [] }, { type: 'model3d', targets: [''] },
  { type: 'model3d', targets: ['m'], views: ['anterior'] }, { type: 'model3d', targets: ['m'], views: [] },
  { type: 'model3d', targets: ['m'], views: ['up'] }, { type: 'model3d', targets: 'm' }, { type: 'sound', src: 'x' },
]

/** Try every value in the pool as `field`, in a deck built round it by `build`. */
function agree(fields: readonly { name: string }[], build: (field: string, value: unknown) => unknown) {
  for (const field of fields) {
    it(`"${field.name}" is allowed the same values by the schema and the loader`, () => {
      const differing = POOL.filter((value) => {
        const deck = build(field.name, value)
        return loads(deck) !== looseDeck(deck)
      }).map((value) => JSON.stringify(value))
      expect(differing).toEqual([])
    })
    it(`"${field.name}" is read by the loader`, () => {
      // If no value at all were refused, the loader would not be looking at the field.
      const refused = POOL.some((value) => !loads(build(field.name, value)))
      const free = ['description', 'source', '$schema', 'clue', 'explain'].includes(field.name)
      expect(refused || free).toBe(true)
      if (free) expect(loads(build(field.name, 7))).toBe(false)
    })
  }
}

describe('deck.json fields', () => {
  agree(DECK_FIELDS, (field, value) => ({ ...base(), [field]: value }))
})

describe('scene fields', () => {
  agree(SCENE_FIELDS, (field, value) => ({ ...base(), scene: { src: 'scene.glb', [field]: value } }))
})

describe('generate fields', () => {
  agree(GENERATE_FIELDS, (field, value) => ({ id: 'base', name: 'Base', generate: { rule: 'times-tables', from: 0, [field]: value } }))
})

describe('item fields', () => {
  agree(ITEM_FIELDS, (field, value) => ({ ...base(), items: [{ ...item('a', 'one'), [field]: value }, item('b', 'two')] }))
})

describe.each(PROMPT_KINDS)('$type prompt fields', (kind) => {
  const whole = (kind.example as { prompt: Record<string, unknown> }).prompt
  agree(
    kind.fields.filter((field) => field.name !== 'type'),
    (field, value) => ({ ...base(), items: [{ ...item('a', 'one'), prompt: { ...whole, [field]: value } }, item('b', 'two')] }),
  )

  it('has an example that loads and fits the schema', () => {
    const deck = { ...base(), items: [kind.example] }
    expect(loads(deck)).toBe(true)
    expect(strictDeck(deck)).toBe(true)
    expect(strictItems([kind.example])).toBe(true)
  })
})

/** A set of records, as small as one can be. */
const records = () => ({
  id: 'base',
  name: 'Base',
  fields: { name: 'text', capital: 'text', flag: 'image' },
  cards: [{ id: 'capital', show: 'name', type: 'capital' }],
  items: [{ id: 'on', name: 'Ontario', capital: ['Toronto', 'York'], flag: 'img/on.svg' }],
})

describe('a set of records', () => {
  it('loads and fits the schema, in one file or in two', () => {
    expect(loads(records())).toBe(true)
    expect(strictDeck(records())).toBe(true)
    const { items, ...deck } = records()
    expect(loads(deck, items)).toBe(true)
    expect(strictDeck(deck)).toBe(true)
    expect(strictItems(items)).toBe(true)
  })

  const refused: [string, unknown][] = [
    ['fields without cards', { ...records(), cards: undefined }],
    ['cards without fields', { ...records(), fields: undefined }],
    ['a field of a kind there is not', { ...records(), fields: { name: 'text', capital: 'text', flag: 'sound' } }],
    ['a field called id', { ...records(), fields: { name: 'text', capital: 'text', id: 'text' } }],
    ['no fields at all', { ...records(), fields: {} }],
    ['no cards at all', { ...records(), cards: [] }],
    ['a rule as well', { ...records(), generate: { rule: 'times-tables' } }],
    ['plain items where records belong', { ...records(), items: [item('a', 'one')] }],
    ['a record whose field is a number', { ...records(), items: [{ id: 'on', name: 'Ontario', capital: 7 }] }],
    ['a record whose field is empty', { ...records(), items: [{ id: 'on', name: 'Ontario', capital: '' }] }],
    ['a record with no id', { ...records(), items: [{ name: 'Ontario', capital: 'Toronto' }] }],
  ]
  it.each(refused)('is refused by the schema and the loader alike: %s', (_, deck) => {
    expect(looseDeck(deck)).toBe(false)
    expect(loads(deck)).toBe(false)
  })
})

describe('card fields', () => {
  const build = (field: string, value: unknown) => ({ ...records(), cards: [{ id: 'capital', show: 'name', type: 'capital', [field]: value }] })
  const names = ['show', 'type', 'clue', 'explain']
  agree(
    CARD_FIELDS.filter((field) => !names.includes(field.name)),
    build,
  )

  // To the schema a field's name is text. Only the loader knows which names the set has.
  it.each(names)('"%s" must be text for both, and the name of a field for the loader', (field) => {
    for (const value of POOL.filter((candidate) => typeof candidate !== 'string' || candidate.trim() === '')) {
      expect([JSON.stringify(value), looseDeck(build(field, value)), loads(build(field, value))]).toEqual([JSON.stringify(value), false, false])
    }
    expect(looseDeck(build(field, 'nowhere'))).toBe(true)
    expect(loads(build(field, 'nowhere'))).toBe(false)
  })

  it('lists exactly the fields a card has', () => {
    expect(CARD_FIELDS.map((field) => field.name)).toEqual(['id', 'name', 'show', 'type', 'ask', 'clue', 'explain'])
  })
})

describe('what a schema cannot say', () => {
  // Each of these fits the schema and is still refused by the loader, which
  // is why a set is checked with the checker and not with the schema alone.
  const cases: [string, unknown][] = [
    ['two items with one id', { ...base(), items: [item('a', 'one'), item('a', 'two')] }],
    ['lookalikes that name no item', { ...base(), lookalikes: [['a', 'nobody']] }],
    ['an answer of punctuation alone', { ...base(), items: [item('a', '!!!')] }],
    ['a 3D prompt with no scene', { id: 'base', name: 'Base', items: [{ ...item('a', 'one'), prompt: { type: 'model3d', targets: ['m'] } }] }],
    ['tables that end before they begin', { id: 'base', name: 'Base', generate: { rule: 'times-tables', from: 9, to: 3 } }],
    ['a card that shows a field the set does not have', { ...records(), cards: [{ id: 'capital', show: 'nowhere', type: 'capital' }] }],
    ['a card that asks for a picture to be typed', { ...records(), cards: [{ id: 'flag', show: 'name', type: 'flag' }] }],
    ['two cards with one id', { ...records(), cards: [records().cards[0], records().cards[0]] }],
    ['two records with one id', { ...records(), items: [records().items[0], records().items[0]] }],
    ['records that make no card', { ...records(), items: [{ id: 'on', name: 'Ontario' }] }],
  ]
  it.each(cases)('%s', (_, deck) => {
    expect(strictDeck(deck)).toBe(true)
    expect(loads(deck)).toBe(false)
  })
})

describe('unknown fields', () => {
  it('are let through by the loader and refused by the schema', () => {
    const deck = { ...base(), lesonSize: 4 }
    expect(loads(deck)).toBe(true)
    expect(strictDeck(deck)).toBe(false)
    const items = [{ ...item('a', 'one'), explanation: 'One.' }]
    expect(loads(base(), items)).toBe(true)
    expect(strictItems(items)).toBe(false)
  })
})

describe('the reference', () => {
  const reference = formatReference()

  it('names every field', () => {
    const fields = [...DECK_FIELDS, ...SCENE_FIELDS, ...GENERATE_FIELDS, ...ITEM_FIELDS, ...CARD_FIELDS, ...PROMPT_KINDS.flatMap((kind) => kind.fields)]
    const absent = fields.filter((field) => !reference.includes(`| \`${field.name}\` |`)).map((field) => field.name)
    expect(absent).toEqual([])
  })

  it('says how a set of records is written', () => {
    expect(reference).toContain('## Sets of records\n')
    expect(reference).toContain('"cards": [')
  })

  it('has a section for every kind of prompt', () => {
    for (const kind of PROMPT_KINDS) expect(reference).toContain(`### ${kind.type}\n`)
  })
})
