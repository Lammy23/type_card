import { describe, expect, it } from 'vitest'
import { lessonSegments } from './queue.ts'
import { Session } from './session.ts'
import { answer, deck, freshProgress, item, morningClock, playing, seededRng, typeText } from './testing.ts'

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

  it('lists each finished showing in order, with how it went', () => {
    const { session, clock } = lesson()
    for (let i = 0; i < 4; i++) answer(session, clock)
    const cue = playing(session).item.id
    typeText(session, clock, 'zzz')
    session.enter()
    answer(session, clock)

    const history = session.history()
    expect(history.map((past) => [past.item.id, past.stage, past.outcome])).toEqual([
      ['mali', 'copy', 'clean'],
      ['chad', 'copy', 'clean'],
      ['peru', 'copy', 'clean'],
      ['fiji', 'copy', 'clean'],
      [cue, 'cue', 'wrong'],
    ])
    // The miss is what the showing is remembered by, not the retyped answer after it.
    expect(history.at(-1)).toMatchObject({ typed: 'zzz', rating: null })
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
