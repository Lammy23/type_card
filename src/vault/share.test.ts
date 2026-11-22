import { describe, expect, it } from 'vitest'
import { renamedDeckJson, setFileName, setNameProblem, SET_NAME_MAX } from './vault.ts'

describe('the file a set is shared as', () => {
  it('is named after the set', () => {
    expect(setFileName('Flags of the world')).toBe('Flags of the world.typecard')
  })

  it('leaves out what Windows refuses in a file name', () => {
    expect(setFileName('Maths: 2 × 2 / 3?')).toBe('Maths 2 × 2 3.typecard')
    expect(setFileName('...hidden...')).toBe('hidden.typecard')
    expect(setFileName('  ')).toBe('Set.typecard')
  })
})

describe('a set\'s name', () => {
  it('cannot be empty or overlong', () => {
    expect(setNameProblem('   ')).toMatch(/Give the set a name/)
    expect(setNameProblem('x'.repeat(SET_NAME_MAX + 1))).toMatch(/80 characters/)
    expect(setNameProblem(' Capitals ')).toBeNull()
  })

  it('is changed in deck.json and nothing else is', () => {
    const before = '{\n  "id": "canada",\n  "name": "Provinces of Canada",\n  "cards": [{ "id": "capital", "name": "Capitals" }],\n  "lessonSize": 6\n}\n'
    const after = renamedDeckJson(before, '  Canada  ')
    const parsed = JSON.parse(after) as { id: string; name: string; cards: { name: string }[]; lessonSize: number }
    expect(parsed.name).toBe('Canada')
    // A card's own name is not the set's.
    expect(parsed.cards[0].name).toBe('Capitals')
    expect(parsed.id).toBe('canada')
    expect(parsed.lessonSize).toBe(6)
    // The name keeps its place, and the file still ends as it did.
    expect(Object.keys(parsed)).toEqual(['id', 'name', 'cards', 'lessonSize'])
    expect(after.endsWith('}\n')).toBe(true)
  })

  it('refuses a deck.json that holds no set', () => {
    expect(() => renamedDeckJson('[1, 2]', 'X')).toThrow(/does not hold a set/)
    expect(() => renamedDeckJson('{ broken', 'X')).toThrow(/not valid JSON/)
  })
})
