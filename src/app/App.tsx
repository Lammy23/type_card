import { useState } from 'react'
import { lessonsOf } from '../core/deck.ts'
import { loadDecks } from './decks.ts'
import { PlayScreen } from './PlayScreen.tsx'
import { SetsScreen } from './SetsScreen.tsx'

interface Playing {
  deckId: string
  lesson: number
  /** Changes on every start, so replaying a lesson builds a fresh session. */
  run: number
}

export function App() {
  const [{ decks, problems }] = useState(loadDecks)
  const [selected, setSelected] = useState(0)
  // Which lesson each set is on. Held in memory only: nothing is saved before M2.
  const [lessonByDeck, setLessonByDeck] = useState<Record<string, number>>({})
  const [playing, setPlaying] = useState<Playing | null>(null)

  const setLesson = (deckId: string, lesson: number) => {
    setLessonByDeck((current) => ({ ...current, [deckId]: lesson }))
  }
  const start = (deckId: string, lesson: number) => {
    setLesson(deckId, lesson)
    setPlaying((current) => ({ deckId, lesson, run: (current?.run ?? 0) + 1 }))
  }

  const deck = playing ? decks.find((candidate) => candidate.id === playing.deckId) : undefined
  if (playing && deck) {
    const lessons = lessonsOf(deck)
    const hasNext = playing.lesson + 1 < lessons.length
    return (
      <PlayScreen
        key={playing.run}
        deck={deck}
        lesson={playing.lesson}
        lessonCount={lessons.length}
        items={lessons[playing.lesson]}
        onExit={() => setPlaying(null)}
        onReplay={() => start(deck.id, playing.lesson)}
        onNextLesson={hasNext ? () => start(deck.id, playing.lesson + 1) : null}
        onFinished={() => {
          // Coming back to the Sets screen after a finished lesson offers the next one.
          if (hasNext) setLesson(deck.id, playing.lesson + 1)
        }}
      />
    )
  }

  return (
    <SetsScreen
      decks={decks}
      problems={problems}
      selected={selected}
      lessonByDeck={lessonByDeck}
      onSelect={setSelected}
      onLesson={setLesson}
      onStart={(deckId) => start(deckId, lessonByDeck[deckId] ?? 0)}
    />
  )
}
