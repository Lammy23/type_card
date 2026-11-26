import { describe, expect, it } from 'vitest'
import { matching, type Command } from '../lammy-kit/Palette.tsx'

const command = (label: string): Command => ({ label, run: () => {} })
const COMMANDS = ['Open: Today', 'Learn: Flags of the world', 'Speedrun: Flags of the world', 'Speedrun: Solid shapes', 'Settings'].map(command)
const found = (query: string) => matching(COMMANDS, query).map((entry) => entry.label)

describe('the palette', () => {
  it('lists everything before anything is typed, in the order given', () => {
    expect(found('')).toEqual(COMMANDS.map((entry) => entry.label))
    expect(found('   ')).toHaveLength(COMMANDS.length)
  })

  it('finds an action by a few letters of each of its words, in any order and any case', () => {
    expect(found('speedrun fl')).toEqual(['Speedrun: Flags of the world'])
    expect(found('FL speed')).toEqual(['Speedrun: Flags of the world'])
    expect(found('flags')).toEqual(['Learn: Flags of the world', 'Speedrun: Flags of the world'])
  })

  it('finds nothing when a word is in no name', () => {
    expect(found('speedrun canada')).toEqual([])
  })
})
