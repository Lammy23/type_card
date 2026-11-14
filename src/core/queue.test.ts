import { describe, expect, it } from 'vitest'
import { LessonQueue, RETURN_GAP } from './queue.ts'
import { item, seededRng } from './testing.ts'
import type { Stage } from './types.ts'

const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => item(id))

/** Walk the queue to the end without missing anything. */
function drain(queue: LessonQueue): { id: string; stage: Stage }[] {
  const seen = []
  for (let entry = queue.current; entry; entry = queue.advance()) {
    seen.push({ id: entry.item.id, stage: entry.stage })
  }
  return seen
}

function idsOf(seen: { id: string; stage: Stage }[], stage: Stage): string[] {
  return seen.filter((entry) => entry.stage === stage).map((entry) => entry.id)
}

describe('LessonQueue', () => {
  it('runs every item through Copy, then Cue, then Recall', () => {
    const seen = drain(new LessonQueue(items, seededRng(7)))
    expect(seen).toHaveLength(24)
    expect(seen.map((entry) => entry.stage)).toEqual([
      ...Array(8).fill('copy'),
      ...Array(8).fill('cue'),
      ...Array(8).fill('recall'),
    ])
    expect(idsOf(seen, 'copy')).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    expect(idsOf(seen, 'cue').toSorted()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    expect(idsOf(seen, 'recall').toSorted()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
  })

  it('shuffles Cue and Recall', () => {
    const seen = drain(new LessonQueue(items, seededRng(7)))
    expect(idsOf(seen, 'cue')).not.toEqual(idsOf(seen, 'copy'))
    expect(idsOf(seen, 'recall')).not.toEqual(idsOf(seen, 'cue'))
  })

  it('never opens a round with the card that closed the one before', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const seen = drain(new LessonQueue(items.slice(0, 3), seededRng(seed)))
      for (let i = 1; i < seen.length; i++) {
        if (seen[i].stage !== seen[i - 1].stage) expect(seen[i].id).not.toBe(seen[i - 1].id)
      }
    }
  })

  it('gives every showing its own key', () => {
    const queue = new LessonQueue(items, seededRng(3))
    const keys = new Set<number>()
    for (let entry = queue.current; entry; entry = queue.advance()) keys.add(entry.key)
    expect(keys.size).toBe(24)
  })

  it('brings a missed card back after two others', () => {
    const queue = new LessonQueue(items, seededRng(1))
    queue.returnCurrent()
    const next = [queue.advance(), queue.advance(), queue.advance()].map((entry) => entry?.item.id)
    expect(RETURN_GAP).toBe(2)
    expect(next).toEqual(['b', 'c', 'a'])
    expect(queue.current?.stage).toBe('copy')
    expect(queue.advance()?.item.id).toBe('d')
  })

  it('keeps a returned card inside its own round', () => {
    const queue = new LessonQueue(items, seededRng(1))
    for (let i = 0; i < 6; i++) queue.advance()
    expect(queue.current?.item.id).toBe('g')
    queue.returnCurrent()
    expect(queue.advance()?.item.id).toBe('h')
    const back = queue.advance()
    expect(back).toMatchObject({ stage: 'copy' })
    expect(back?.item.id).toBe('g')
    expect(queue.advance()?.stage).toBe('cue')
  })

  it('repeats the last card of a round straight away when it is missed', () => {
    const queue = new LessonQueue(items, seededRng(1))
    for (let i = 0; i < 7; i++) queue.advance()
    expect(queue.current?.item.id).toBe('h')
    queue.returnCurrent()
    const back = queue.advance()
    expect(back?.item.id).toBe('h')
    expect(back?.stage).toBe('copy')
  })

  it('does not open the next round with a card that just returned', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const queue = new LessonQueue(items.slice(0, 3), seededRng(seed))
      queue.advance()
      queue.advance()
      queue.returnCurrent()
      const returned = queue.advance()
      const opener = queue.advance()
      expect(returned?.stage).toBe('copy')
      expect(opener?.stage).toBe('cue')
      expect(opener?.item.id).not.toBe(returned?.item.id)
    }
  })

  it('reports each round growing by one for every miss', () => {
    const queue = new LessonQueue(items, seededRng(1))
    expect(queue.progress()).toEqual([
      { stage: 'copy', done: 0, total: 8 },
      { stage: 'cue', done: 0, total: 8 },
      { stage: 'recall', done: 0, total: 8 },
    ])
    queue.returnCurrent()
    queue.advance()
    expect(queue.progress()[0]).toEqual({ stage: 'copy', done: 1, total: 9 })
  })

  it('ends when the last card is done', () => {
    const queue = new LessonQueue(items.slice(0, 1), seededRng(1))
    expect(queue.advance()?.stage).toBe('cue')
    expect(queue.advance()?.stage).toBe('recall')
    expect(queue.advance()).toBeNull()
    expect(queue.current).toBeNull()
  })
})
