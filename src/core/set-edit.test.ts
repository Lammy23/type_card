import { describe, expect, it } from 'vitest'
import { freshId, joinAnswers, judge, openSet, splitAnswers, withItemEdit, withList, type SetSource } from './set-edit.ts'
import { deckJsonText, itemsJsonText } from './write.ts'

const gas = (id: string, name: string, more: Record<string, unknown> = {}) => ({ id, answers: [name], prompt: { type: 'text', src: id }, ...more })
const DECK = { id: 'gases', name: 'Gases', source: 'A table.', lesonSize: 4 }
const ITEMS = [gas('He', 'helium', { clue: 'the Sun', note: 'kept' }), gas('Ne', 'neon'), gas('Ar', 'argon')]
const inTwo: SetSource = { deckJson: deckJsonText(DECK), itemsJson: itemsJsonText(ITEMS) }
const inOne: SetSource = { deckJson: deckJsonText({ ...DECK, items: ITEMS }), itemsJson: null }

describe('opening a set to edit', () => {
  it('finds the list in items.json, or in deck.json when there is no items.json', () => {
    expect(openSet(inTwo)).toMatchObject({ listIn: 'items.json', list: ITEMS })
    expect(openSet(inOne)).toMatchObject({ listIn: 'deck.json', list: ITEMS })
  })

  it('will not open a set built by a rule, or files that are not a set', () => {
    expect(openSet({ deckJson: '{"id":"t","name":"T","generate":{"rule":"times-tables"}}', itemsJson: null })).toBeNull()
    expect(openSet({ deckJson: '{nope', itemsJson: null })).toBeNull()
    expect(openSet({ deckJson: '{"id":"t"}', itemsJson: '{"not":"a list"}' })).toBeNull()
    expect(openSet({ deckJson: '{"id":"t"}', itemsJson: '[1, 2]' })).toBeNull()
  })
})

describe('writing a set back', () => {
  it('changes only the file the list is in, and keeps what the app does not read', () => {
    const set = openSet(inTwo)!
    const after = withList(set, inTwo, [ITEMS[0], gas('Kr', 'krypton')])
    expect(after.deckJson).toBe(inTwo.deckJson)
    expect(after.itemsJson).toBe('[\n  {"id":"He","answers":["helium"],"prompt":{"type":"text","src":"He"},"clue":"the Sun","note":"kept"},\n  {"id":"Kr","answers":["krypton"],"prompt":{"type":"text","src":"Kr"}}\n]\n')
  })

  it('keeps a list that lives in deck.json there, with the rest of deck.json as it was', () => {
    const set = openSet(inOne)!
    const after = withList(set, inOne, [ITEMS[1]])
    expect(after.itemsJson).toBeNull()
    expect(JSON.parse(after.deckJson)).toEqual({ ...DECK, items: [ITEMS[1]] })
  })

  it('writes back exactly what it read when nothing changed', () => {
    const set = openSet(inTwo)!
    expect(withList(set, inTwo, set.list)).toEqual(inTwo)
  })
})

describe('judging a list as it is edited', () => {
  const set = openSet(inTwo)!

  it('has nothing to say about a set that is sound', () => {
    const judged = judge(set, ITEMS)
    expect(judged.deck?.items).toHaveLength(3)
    expect(judged).toMatchObject({ errors: [], warnings: [] })
    expect(judged.rows.size).toBe(0)
  })

  it('names the row the loader cannot read, so nothing is written', () => {
    const judged = judge(set, [ITEMS[0], { ...ITEMS[1], answers: [] }, ITEMS[2]])
    expect(judged.deck).toBeNull()
    expect(judged.errors).toEqual(['deck "gases", item 2 ("Ne"): "answers" must list at least one answer'])
    expect([...judged.rows]).toEqual([1])
  })

  it('names both rows that share an id', () => {
    const judged = judge(set, [ITEMS[0], gas('He', 'hydrogen')])
    expect(judged.errors).toEqual(['deck "gases": two items share the id "He"'])
    expect([...judged.rows]).toEqual([0, 1])
  })

  it('names the row a warning is about, and still gives the set', () => {
    const judged = judge(set, [ITEMS[0], gas('Ne', 'neon ')])
    expect(judged.deck).not.toBeNull()
    expect(judged.warnings.map((warning) => warning.code)).toEqual(['answer-spacing'])
    expect([...judged.rows]).toEqual([1])
  })

  it('reads a set of records, and names a record by the items made from it', () => {
    const source: SetSource = {
      deckJson: deckJsonText({ id: 'ca', name: 'Canada', source: 'A table.', fields: { name: 'text', capital: 'text' }, cards: [{ id: 'capital', show: 'name', type: 'capital' }] }),
      itemsJson: itemsJsonText([{ id: 'on', name: 'Ontario', capital: 'Toronto' }, { id: 'qc', name: 'Quebec', capital: 'Quebec City ' }]),
    }
    const records = openSet(source)!
    const judged = judge(records, records.list)
    expect(judged.deck?.items.map((item) => item.id)).toEqual(['on:capital', 'qc:capital'])
    expect([...judged.rows]).toEqual([1])
    expect(judge(records, [{ id: 'on', name: 'Ontario', capital: '' }]).errors[0]).toContain('record 1 ("on"): "capital" must be text')
  })
})

describe('an edit from the edit page, laid into the file', () => {
  it('changes what was changed and leaves the rest of the item as it was', () => {
    const list = withItemEdit(ITEMS, 'He', { answers: ['helium', 'He gas'], clue: null, explain: 'He is helium.', src: 'He₂' })
    expect(list?.[0]).toEqual({ id: 'He', answers: ['helium', 'He gas'], prompt: { type: 'text', src: 'He₂' }, explain: 'He is helium.', note: 'kept' })
    expect(list?.slice(1)).toEqual(ITEMS.slice(1))
    expect(ITEMS[0]).toHaveProperty('clue', 'the Sun')
  })

  it('says so when the item is no longer in the list', () => {
    expect(withItemEdit(ITEMS, 'Xe', { clue: 'a stranger' })).toBeNull()
  })
})

describe('small things the table needs', () => {
  it('finds an id nothing has yet', () => {
    expect(freshId(ITEMS)).toBe('new-1')
    expect(freshId([...ITEMS, { id: 'new-1' }, { id: 'new-2' }])).toBe('new-3')
  })

  it('reads several answers from one cell and writes them back the same way', () => {
    expect(splitAnswers(' Burma ;  Myanmar  (Burma);; ')).toEqual(['Burma', 'Myanmar (Burma)'])
    expect(joinAnswers(['Burma', 'Myanmar'])).toBe('Burma; Myanmar')
    expect(splitAnswers(joinAnswers(['Bonaire, Sint Eustatius and Saba', 'BES']))).toEqual(['Bonaire, Sint Eustatius and Saba', 'BES'])
  })
})
