import { useEffect } from 'react'
import { lessonsOf } from '../core/deck.ts'
import type { Deck } from '../core/types.ts'
import { PromptView } from './PromptView.tsx'

interface Props {
  decks: Deck[]
  problems: string[]
  selected: number
  lessonByDeck: Record<string, number>
  onSelect: (index: number) => void
  onLesson: (deckId: string, lesson: number) => void
  onStart: (deckId: string) => void
}

/** Pick a set and a lesson. Everything here works from the keyboard. */
export function SetsScreen({ decks, problems, selected, lessonByDeck, onSelect, onLesson, onStart }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const deck = decks[selected]
      if (!deck) return
      const lessonCount = lessonsOf(deck).length
      const lesson = lessonByDeck[deck.id] ?? 0

      if (event.key === 'ArrowDown') onSelect(Math.min(selected + 1, decks.length - 1))
      else if (event.key === 'ArrowUp') onSelect(Math.max(selected - 1, 0))
      else if (event.key === 'ArrowRight') onLesson(deck.id, Math.min(lesson + 1, lessonCount - 1))
      else if (event.key === 'ArrowLeft') onLesson(deck.id, Math.max(lesson - 1, 0))
      else if (event.key === 'Enter') {
        // A focused button handles its own Enter.
        if (event.target instanceof HTMLButtonElement) return
        onStart(deck.id)
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [decks, selected, lessonByDeck, onSelect, onLesson, onStart])

  return (
    <main className="screen sets">
      <header className="masthead">
        <p className="eyebrow">Spaced repetition, typed</p>
        <h1>Type Card</h1>
        <p className="lede">Pick a set and a lesson. Each lesson takes 8 items through three rounds: copy the answer, type it from a first letter and a clue, then type it from memory.</p>
      </header>

      {problems.length > 0 && (
        <div className="problems" role="alert">
          <h2>Sets that could not be read</h2>
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}

      <ul className="deck-list" aria-label="Sets">
        {decks.map((deck, index) => {
          const lessons = lessonsOf(deck)
          const lesson = Math.min(lessonByDeck[deck.id] ?? 0, lessons.length - 1)
          const items = lessons[lesson]
          const first = items[0]
          const last = items[items.length - 1]
          const isSelected = index === selected
          return (
            <li
              key={deck.id}
              className="deck"
              data-selected={isSelected}
              aria-current={isSelected ? 'true' : undefined}
              onClick={() => onSelect(index)}
            >
              <div className="deck-head">
                <h2>{deck.name}</h2>
                <p className="deck-size">
                  {deck.items.length} items · {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'}
                </p>
              </div>
              {deck.description && <p className="deck-about">{deck.description}</p>}
              <div className="deck-row">
                <div className="stepper">
                  <button
                    type="button"
                    className="btn btn-square"
                    aria-label="Previous lesson"
                    disabled={lesson === 0}
                    onClick={() => onLesson(deck.id, lesson - 1)}
                  >
                    ‹
                  </button>
                  <span className="stepper-label">
                    Lesson {lesson + 1} of {lessons.length}
                  </span>
                  <button
                    type="button"
                    className="btn btn-square"
                    aria-label="Next lesson"
                    disabled={lesson === lessons.length - 1}
                    onClick={() => onLesson(deck.id, lesson + 1)}
                  >
                    ›
                  </button>
                </div>
                <p className="deck-range">
                  <PromptView item={first} slot="inline" />
                  {items.length > 1 && (
                    <>
                      <span className="deck-range-to">to</span>
                      <PromptView item={last} slot="inline" />
                    </>
                  )}
                </p>
                <button type="button" className="btn btn-primary" onClick={() => onStart(deck.id)}>
                  Start
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <p className="keys">
        <kbd>↑</kbd> <kbd>↓</kbd> set <span className="keys-gap" /> <kbd>←</kbd> <kbd>→</kbd> lesson <span className="keys-gap" /> <kbd>Enter</kbd> start
      </p>
      <p className="note">Progress is not saved yet. Scheduling and storage arrive with the next milestone.</p>
    </main>
  )
}
