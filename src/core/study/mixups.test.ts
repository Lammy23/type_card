import { describe, expect, it } from 'vitest'
import { mixupsOf } from './mixups.ts'
import { deck, item } from './testing.ts'
import type { Attempt } from '../sets/types.ts'

const flags = deck([item('td', 'Chad'), item('ro', 'Romania'), item('id', 'Indonesia'), item('mc', 'Monaco')], { id: 'flags' })

/** `typed`'s answer given when `shown` was on the card. */
function confusion(shown: string, typed: string, day = 20_000, overrides: Partial<Attempt> = {}): Attempt {
  return {
    deckId: 'flags',
    itemId: shown,
    ts: day,
    day,
    mode: 'review',
    stage: 'recall',
    outcome: 'confusion',
    rating: 'again',
    typed,
    confusedWith: typed,
    firstKeyMs: null,
    totalMs: 0,
    keystrokes: 0,
    backspaces: 0,
    run: null,
    ...overrides,
  }
}

describe('mixupsOf', () => {
  it('counts a pair in both directions as one confusion', () => {
    const log = [confusion('td', 'ro'), confusion('ro', 'td', 20_003), confusion('ro', 'td', 20_001)]
    expect(mixupsOf(log, flags)).toEqual([
      { a: flags.items[0], b: flags.items[1], aAsB: 1, bAsA: 2, total: 3, lastDay: 20_003 },
    ])
  })

  it('puts the worst pair first, and the more recent of two equals', () => {
    const log = [
      confusion('id', 'mc', 20_001),
      confusion('td', 'ro', 20_005),
      confusion('mc', 'id', 20_002),
      confusion('td', 'mc', 20_009),
    ]
    expect(mixupsOf(log, flags).map((pair) => `${pair.a.id}-${pair.b.id}:${pair.total}`)).toEqual(['id-mc:2', 'td-mc:1', 'td-ro:1'])
  })

  it('counts every stage and mode, since a mix-up is a mix-up wherever it happens', () => {
    const log = [confusion('td', 'ro', 20_000, { stage: 'cue', rating: null, mode: 'lesson' }), confusion('td', 'ro', 20_000, { mode: 'speedrun' })]
    expect(mixupsOf(log, flags)[0].total).toBe(2)
  })

  it('leaves out other outcomes, other sets and items no longer in the set', () => {
    const log = [
      confusion('td', 'ro', 20_000, { outcome: 'wrong', confusedWith: null }),
      confusion('td', 'ro', 20_000, { deckId: 'capitals' }),
      confusion('td', 'xx'),
      confusion('xx', 'td'),
    ]
    expect(mixupsOf(log, flags)).toEqual([])
  })
})
