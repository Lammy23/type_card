import { describe, expect, it } from 'vitest'
import { lessonSegments } from './study/queue.ts'
import { Session } from './study/session.ts'
import { answer, deck, freshProgress, item, morningClock, playing, seededRng, typeText } from './study/testing.ts'

const names = ['Mali', 'Chad', 'Peru', 'Fiji']
const flags = deck(names.map((name) => item(name.toLowerCase(), name)))

function lesson() {
  const clock = morningClock()
  const { progress } = freshProgress([flags])
  const plan = { kind: 'lesson' as const, segments: lessonSegments(flags, flags.items, seededRng(2)), returnMisses: true }
  return { session: new Session(plan, { recorder: progress, now: clock.now }), clock }
}

describe('looking back at cards already done', () => {
  it('has no history before the first card is done', () => {
    expect(lesson().session.history()).toEqual([])
  })

  it('lists each finished showing of the round in order, with how it went', () => {
    const { session, clock } = lesson()
    for (let i = 0; i < 3; i++) answer(session, clock)
    expect(session.history().map((past) => [past.item.id, past.stage, past.outcome])).toEqual([
      ['mali', 'copy', 'clean'],
      ['chad', 'copy', 'clean'],
      ['peru', 'copy', 'clean'],
    ])

    answer(session, clock)
    const cue = playing(session).item.id
    typeText(session, clock, 'zzz')
    session.enter()
    answer(session, clock)

    const history = session.history()
    expect(history.map((past) => [past.item.id, past.stage, past.outcome])).toEqual([[cue, 'cue', 'wrong']])
    // The miss is what the showing is remembered by, not the retyped answer after it.
    expect(history.at(-1)).toMatchObject({ typed: 'zzz', rating: null })
  })

  it('stops at the start of the round, so Recall never shows an answer from Cue or Copy', () => {
    const { session, clock } = lesson()
    for (let i = 0; i < 8; i++) answer(session, clock)
    expect(playing(session).stage).toBe('recall')
    // Nothing to look back at on the round's first card, and nothing behind it in the carousel.
    expect(session.history()).toEqual([])
    expect(playing(session).cards.map((card) => card.slot)).toEqual(['current', 'next'])
    const cueKeys = [0, 1, 2, 3, 4, 5, 6, 7]
    for (const key of cueKeys) expect(session.cardsAround(key)).toBeNull()

    answer(session, clock)
    const history = session.history()
    expect(history.map((past) => past.stage)).toEqual(['recall'])
    // The first card of the round has nothing behind it either when it is looked back at.
    expect(session.cardsAround(history[0].key)?.map((card) => card.slot)).toEqual(['current', 'next'])
    expect(playing(session).cards.map((card) => [card.slot, card.stage])).toEqual([
      ['prev', 'recall'],
      ['current', 'recall'],
      ['next', 'recall'],
    ])
  })

  it('opens each round without the last round\'s card behind it', () => {
    const { session, clock } = lesson()
    for (let i = 0; i < 3; i++) answer(session, clock)
    expect(playing(session).cards.map((card) => card.slot)).toEqual(['gone', 'prev', 'current', 'next'])
    answer(session, clock)
    expect(playing(session)).toMatchObject({ stage: 'cue' })
    expect(playing(session).cards.map((card) => [card.slot, card.stage])).toEqual([
      ['current', 'cue'],
      ['next', 'cue'],
    ])
  })

  it('shows the carousel around a past card, and does not change the session', () => {
    const { session, clock } = lesson()
    for (let i = 0; i < 3; i++) answer(session, clock)
    const before = session.getSnapshot()
    const second = session.history()[1]
    const around = session.cardsAround(second.key)
    expect(around?.map((card) => [card.slot, card.item.id])).toEqual([
      ['prev', 'mali'],
      ['current', 'chad'],
      ['next', 'peru'],
    ])
    expect(session.getSnapshot()).toBe(before)
    expect(session.cardsAround(-1)).toBeNull()
  })
})

describe('taking up an edit mid-session', () => {
  it('accepts the new answers on the card being asked', () => {
    const { session, clock } = lesson()
    for (let i = 0; i < 4; i++) answer(session, clock)
    const asked = playing(session).item
    asked.answers = [...asked.answers, 'Somewhere']
    session.refresh()
    typeText(session, clock, 'somewhere')
    expect(session.history().at(-1)).toMatchObject({ item: asked, outcome: 'clean' })
  })

  it('keeps a miss being retyped, now with the new main answer', () => {
    const { session, clock } = lesson()
    for (let i = 0; i < 4; i++) answer(session, clock)
    session.enter()
    const asked = playing(session).item
    asked.answers = ['Elsewhere']
    session.refresh()
    expect(playing(session)).toMatchObject({ mode: 'fix', target: 'Elsewhere' })
  })
})
