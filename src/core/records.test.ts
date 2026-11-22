import { describe, expect, it } from 'vitest'
import { contentFindings } from './sets/check.ts'
import { parseDeck } from './sets/deck.ts'
import { Matcher } from './answers/matcher.ts'
import { Memory } from './study/memory.ts'
import { RECORD_GAP, spreadRecords, type Card } from './study/queue.ts'
import { createScheduler } from './study/scheduler.ts'
import { lessonLength, lessonPlan, lessonPool, statusOf } from './study/today.ts'
import type { Deck } from './sets/types.ts'

/**
 * A set of records: facts written once, and the kinds of card made from
 * them. The loader turns it into ordinary items, so these tests are about
 * what comes out and about the few places that then treat a record's cards
 * as belonging together.
 */

const FIELDS = { name: 'text', capital: 'text', abbr: 'text', flag: 'image' }
const CARDS = [
  { id: 'flag', name: 'Flags', show: 'flag', type: 'name' },
  { id: 'capital', show: 'name', type: 'capital', ask: 'Capital' },
  { id: 'of', show: 'capital', type: 'name', ask: 'Is the capital of' },
]
const RECORDS = [
  { id: 'on', name: 'Ontario', capital: 'Toronto', abbr: 'ON', flag: 'img/on.png' },
  { id: 'qc', name: 'Quebec', capital: ['Quebec City', 'Quebec'], abbr: 'QC', flag: 'img/qc.png' },
  { id: 'nu', name: 'Nunavut', capital: 'Iqaluit', abbr: 'NU' },
]
const base = (change: Record<string, unknown> = {}) => ({ id: 'canada', name: 'Canada', source: 'A table.', fields: FIELDS, cards: CARDS, ...change })
const canada = (change: Record<string, unknown> = {}, records: unknown = RECORDS): Deck => parseDeck(base(change), records)
/** Why a set is refused. Records given as undefined mean the set has no list of them at all. */
const refusal = (change: Record<string, unknown>, records: unknown): string => {
  try {
    parseDeck(base(change), records)
    return 'loaded'
  } catch (error) {
    return (error as Error).message
  }
}

describe('a set of records', () => {
  const deck = canada()

  it('makes one item for each card of each record, one kind of card after another', () => {
    expect(deck.items.map((item) => item.id)).toEqual(['on:flag', 'qc:flag', 'on:capital', 'qc:capital', 'nu:capital', 'on:of', 'qc:of', 'nu:of'])
  })

  it('shows one field and asks for another', () => {
    const [flag, , capital] = deck.items
    expect(flag).toMatchObject({ prompt: { type: 'image', src: 'img/on.png' }, answers: ['Ontario'], record: 'on', card: 'flag' })
    expect(flag.ask).toBeUndefined()
    expect(capital).toMatchObject({ prompt: { type: 'text', src: 'Ontario' }, answers: ['Toronto'], ask: 'Capital', record: 'on', card: 'capital' })
  })

  it('accepts every answer of a field that lists several, and shows the first', () => {
    const byId = new Map(deck.items.map((item) => [item.id, item]))
    expect(byId.get('qc:capital')?.answers).toEqual(['Quebec City', 'Quebec'])
    expect(byId.get('qc:of')?.prompt).toEqual({ type: 'text', src: 'Quebec City' })
  })

  it('makes no card for a record that lacks a field the card needs', () => {
    expect(deck.items.some((item) => item.id === 'nu:flag')).toBe(false)
  })

  it('keeps the kinds of card and the records as the files give them', () => {
    expect(deck.cards?.map((card) => [card.id, card.name])).toEqual([['flag', 'Flags'], ['capital', 'capital'], ['of', 'of']])
    expect(deck.records?.map((record) => record.id)).toEqual(['on', 'qc', 'nu'])
    expect(deck.records?.[1].values.capital).toEqual({ prompt: { type: 'text', src: 'Quebec City' }, answers: ['Quebec City', 'Quebec'] })
  })

  it('puts each kind of card in a block of its own', () => {
    expect(deck.items.map((item) => item.group)).toEqual([1, 1, 2, 2, 2, 3, 3, 3])
  })

  it('finds its pictures, for the cards and for the records', () => {
    const found = parseDeck(base(), RECORDS, { asset: (path) => `vault://${path}` })
    expect(found.items[0].prompt).toMatchObject({ url: 'vault://img/on.png' })
    expect(found.records?.[0].values.flag.prompt).toMatchObject({ url: 'vault://img/on.png' })
  })

  it('takes a clue and a line after a miss from fields the card names', () => {
    const fields = { ...FIELDS, hint: 'text', about: 'text' }
    const cards = [{ id: 'capital', show: 'name', type: 'capital', clue: 'hint', explain: 'about' }]
    const records = [{ id: 'on', name: 'Ontario', capital: 'Toronto', hint: 'on Lake Ontario', about: 'Toronto is the capital of Ontario.' }, RECORDS[1]]
    const [first, second] = canada({ fields, cards }, records).items
    expect(first).toMatchObject({ clue: 'on Lake Ontario', explain: 'Toronto is the capital of Ontario.' })
    expect(second.clue).toBeUndefined()
  })

  it('may keep its records in deck.json', () => {
    expect(parseDeck(base({ items: RECORDS })).items).toHaveLength(8)
  })
})

describe('a set of records that cannot be used', () => {
  const cases: [string, Record<string, unknown>, unknown, string][] = [
    ['fields without cards', { cards: undefined }, RECORDS, '"fields" is for a set of records, which also needs "cards"'],
    ['cards without fields', { fields: undefined }, RECORDS, 'needs "fields"'],
    ['a field of an unknown kind', { fields: { ...FIELDS, flag: 'picture' } }, RECORDS, 'field "flag" must be one of "text", "latex", "image"'],
    ['a field called id', { fields: { ...FIELDS, id: 'text' } }, RECORDS, 'cannot name a field "id"'],
    ['no cards', { cards: [] }, RECORDS, '"cards" must list at least one kind of card'],
    ['a card that shows a field that is not there', { cards: [{ id: 'flag', show: 'flagg', type: 'name' }] }, RECORDS, 'card "flag": "show" names "flagg", which is not in "fields"'],
    ['a card that asks for a picture', { cards: [{ id: 'flag', show: 'name', type: 'flag' }] }, RECORDS, '"type" must name a text field, since it is what is typed, and "flag" is an image'],
    ['a card that shows what it asks for', { cards: [{ id: 'same', show: 'name', type: 'name' }] }, RECORDS, 'shows the field it asks for'],
    ['a card id with a colon', { cards: [{ id: 'a:b', show: 'flag', type: 'name' }] }, RECORDS, '"id" cannot have a colon in it'],
    ['two cards with one id', { cards: [CARDS[0], CARDS[0]] }, RECORDS, 'two cards share the id "flag"'],
    ['a clue that is a picture', { cards: [{ ...CARDS[1], clue: 'flag' }] }, RECORDS, '"clue" must name a text field'],
    ['a rule as well', { generate: { rule: 'times-tables' } }, RECORDS, 'a set has "cards" or "generate", not both'],
    ['no list of records', {}, undefined, 'needs its records as a list'],
    ['two records with one id', {}, [RECORDS[0], RECORDS[0]], 'two records share the id "on"'],
    ['a field left empty', {}, [{ ...RECORDS[0], capital: '' }], 'record 1 ("on"): "capital" must be text'],
    ['a field with an empty list', {}, [{ ...RECORDS[0], capital: [] }], 'record 1 ("on"): "capital" must be text'],
    ['a picture outside the folder', {}, [{ ...RECORDS[0], flag: '../on.png' }], 'image "../on.png" must be a path inside the set\'s folder'],
    ['a record that is not an object', {}, ['on'], 'record 1: must be an object'],
    ['records that make no card', { cards: [CARDS[0]] }, [RECORDS[2]], 'so the set has no cards'],
    ['an answer of punctuation alone', {}, [{ ...RECORDS[0], capital: '!!' }], 'item "on:capital" has an answer with nothing to type in it'],
  ]

  it.each(cases)('%s', (_, change, records, words) => {
    expect(refusal(change, records)).toContain(words)
  })
})

describe('answers in a set of records', () => {
  const deck = canada()
  const matcher = new Matcher(deck)
  const item = (id: string) => deck.items.find((candidate) => candidate.id === id)!

  it('are a mix-up only within one kind of card', () => {
    // Quebec at Ontario's flag is another flag. It is that flag which was mixed up, not Quebec's capital card.
    expect(matcher.check(item('on:flag'), 'Quebec')).toMatchObject({ outcome: 'confusion', other: { id: 'qc:flag' } })
    // Toronto answers a different kind of card about the same record.
    expect(matcher.check(item('on:flag'), 'Toronto')).toEqual({ outcome: 'wrong' })
    expect(matcher.live(item('on:flag'), 'Toronto')).toEqual({ kind: 'none' })
  })

  it('wait for a pause only when a longer answer of the same kind begins the same way', () => {
    // "Quebec" begins "Quebec City", which is a capital. A card that asks for provinces need not wait for it.
    expect(matcher.live(item('qc:flag'), 'Quebec')).toEqual({ kind: 'match', settle: 'now' })
    // On the capital card it is the item's own longer answer, so it waits.
    expect(matcher.live(item('qc:capital'), 'Quebec')).toEqual({ kind: 'match', settle: 'pause' })
  })
})

describe('lessons on a set of records', () => {
  const deck = canada({ lessonSize: 4 })

  it('take one kind of card at a time', async () => {
    const memory = new Memory(await createScheduler())
    const { fresh } = statusOf(deck, memory, 1)
    // Two flags are left to learn, so the lesson is two, not topped up with capitals.
    expect(lessonPool(fresh).map((item) => item.id)).toEqual(['on:flag', 'qc:flag'])
    expect(lessonLength(deck, fresh)).toBe(2)
    const plan = lessonPlan(deck, memory, 1, () => 0.5)
    expect(new Set(plan.segments.flatMap((segment) => segment.cards.map((card) => card.item.card)))).toEqual(new Set(['flag']))
  })

  it('go on to the next kind once one is done', () => {
    const capitals = deck.items.filter((item) => item.card !== 'flag')
    expect(lessonPool(capitals).map((item) => item.id)).toEqual(['on:capital', 'qc:capital', 'nu:capital'])
    expect(lessonLength(deck, capitals)).toBe(3)
  })

  it('stay within one kind when new items are taken at random', async () => {
    const random = canada({ lessonSize: 4, newOrder: 'random' })
    const plan = lessonPlan(random, new Memory(await createScheduler()), 1, () => 0.9)
    expect(plan.segments[0].cards.map((card) => card.item.card)).toEqual(['flag', 'flag'])
  })

  it('leave a plain set as it was', () => {
    const plain = parseDeck({ id: 'p', name: 'P', lessonSize: 2, items: ['a', 'b', 'c'].map((id) => ({ id, answers: [id], prompt: { type: 'text', src: id } })) })
    expect(lessonPool(plain.items)).toHaveLength(3)
    expect(lessonLength(plain, plain.items)).toBe(2)
  })
})

describe('spreadRecords', () => {
  const deck = canada()
  const cards = (ids: string[]): Card[] => ids.map((id) => ({ deck, item: deck.items.find((item) => item.id === id)! }))
  const ids = (list: Card[]) => list.map((card) => card.item.id)

  it('moves two cards of one record apart', () => {
    const spread = ids(spreadRecords(cards(['on:capital', 'on:of', 'qc:capital', 'nu:capital', 'qc:of', 'nu:of'])))
    expect(spread.slice().sort()).toEqual(['nu:capital', 'nu:of', 'on:capital', 'on:of', 'qc:capital', 'qc:of'])
    for (const record of ['on', 'qc', 'nu']) {
      const places = spread.flatMap((id, index) => (id.startsWith(`${record}:`) ? [index] : []))
      expect(places[1] - places[0]).toBeGreaterThanOrEqual(3)
    }
  })

  it('keeps them as far apart as it can when there is nothing to put between', () => {
    expect(ids(spreadRecords(cards(['on:capital', 'on:of', 'on:flag', 'qc:flag'])))).toEqual(['on:capital', 'qc:flag', 'on:of', 'on:flag'])
  })

  it('leaves alone an order that is already spread, and a list with no records in it', () => {
    const spreadAlready = ['on:flag', 'qc:flag', 'nu:capital', 'on:capital', 'qc:capital', 'nu:of']
    expect(ids(spreadRecords(cards(spreadAlready), 2))).toEqual(spreadAlready)
    const plain = parseDeck({ id: 'p', name: 'P', items: ['a', 'b', 'c'].map((id) => ({ id, answers: [id], prompt: { type: 'text', src: id } })) })
    const list = plain.items.map((item) => ({ deck: plain, item }))
    expect(spreadRecords(list)).toEqual(list)
    expect(RECORD_GAP).toBeGreaterThan(1)
  })
})

describe('what the checker says of a set of records', () => {
  const codes = (deck: Deck) => contentFindings(deck).map((finding) => finding.code)

  it('has nothing to say about a sound one', () => {
    expect(contentFindings(canada())).toEqual([])
  })

  it('does not count a name that answers several kinds of card as shared', () => {
    // Ontario is the answer to on:flag and on:of, and that is the point of the set.
    expect(codes(canada())).not.toContain('shared-answer')
  })

  it('warns when two kinds of card show one field and neither says what it wants', () => {
    const cards = [{ id: 'capital', show: 'name', type: 'capital' }, { id: 'abbr', show: 'name', type: 'abbr' }]
    const found = contentFindings(canada({ cards }))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ code: 'same-prompt', level: 'warning' })
    expect(found[0].message).toContain('cards "capital" and "abbr" show the same field')
  })

  it('is content once each says what it wants', () => {
    const cards = [{ id: 'capital', show: 'name', type: 'capital', ask: 'Capital' }, { id: 'abbr', show: 'name', type: 'abbr', ask: 'Postal abbreviation' }]
    expect(contentFindings(canada({ cards }))).toEqual([])
  })

  it('warns of a kind of card that no record can make, and of a record that makes none', () => {
    const cards = [CARDS[0]]
    const found = contentFindings(canada({ cards }))
    expect(found.map((finding) => finding.code)).toEqual(['card-unused'])
    expect(found[0].message).toContain('1 record makes no card')
    expect(found[0].message).toContain('"nu"')

    const none = contentFindings(canada({ fields: { ...FIELDS, arms: 'image' }, cards: [...CARDS, { id: 'arms', show: 'arms', type: 'name' }] }))
    expect(none.map((finding) => finding.message)).toEqual(['card "arms": no record has both "arms" and "name", so it makes no items'])
  })
})
