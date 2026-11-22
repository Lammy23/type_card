import { describe, expect, it } from 'vitest'
import { fieldsOf } from '../sets/edit.ts'
import { hashText } from './hash.ts'
import { checkingOf, stampOf, stampsOf } from './review.ts'
import type { Item } from '../sets/types.ts'

const item = (id: string, answer: string, extra: Partial<Item> = {}): Item => ({
  id,
  answers: [answer],
  prompt: { type: 'text', src: id },
  ...extra,
})

describe('hashText', () => {
  it('gives the same text the same fingerprint, and other text another', () => {
    expect(hashText('helium')).toBe(hashText('helium'))
    expect(hashText('helium')).not.toBe(hashText('helium '))
    expect(hashText('')).toHaveLength(11)
  })
})

describe('stampOf', () => {
  const base = item('He', 'helium', { clue: 'the sun', explain: 'He is helium.' })

  it('changes when anything the item teaches changes', () => {
    const stamp = stampOf(fieldsOf(base))
    const changes: Partial<Item>[] = [
      { answers: ['Helium'] },
      { answers: ['helium', 'He'] },
      { prompt: { type: 'text', src: 'HE' } },
      { prompt: { type: 'latex', src: 'He' } },
      { clue: 'the Sun' },
      { clue: undefined },
      { explain: 'He is helium, a noble gas.' },
    ]
    for (const change of changes) expect(stampOf(fieldsOf({ ...base, ...change }))).not.toBe(stamp)
  })

  it('does not change with what is not taught', () => {
    const stamp = stampOf(fieldsOf(base))
    expect(stampOf(fieldsOf({ ...base, group: 2, lookalikes: ['Ne'] }))).toBe(stamp)
    // Where a picture is loaded from is the app's business, not the set's.
    const picture = item('jp', 'Japan', { prompt: { type: 'image', src: 'img/jp.svg' } })
    const loaded = item('jp', 'Japan', { prompt: { type: 'image', src: 'img/jp.svg', url: 'asset://x/jp.svg' } })
    expect(stampOf(fieldsOf(loaded))).toBe(stampOf(fieldsOf(picture)))
  })

  it('tells 3D parts and views apart', () => {
    const part = (targets: string[], views?: ('anterior' | 'left')[]) =>
      stampOf(fieldsOf(item('p', 'parietal', { prompt: { type: 'model3d', targets, ...(views ? { views } : {}) } })))
    expect(part(['a'])).not.toBe(part(['a', 'b']))
    expect(part(['a'])).not.toBe(part(['a'], ['left']))
    expect(part(['a'], ['left'])).toBe(part(['a'], ['left']))
  })
})

describe('checkingOf', () => {
  const items = [item('He', 'helium'), item('Ne', 'neon'), item('Ar', 'argon')]

  it('has every item of a set never approved waiting as new', () => {
    const checking = checkingOf(items, fieldsOf, undefined)
    expect(checking.state).toBe('unseen')
    expect([...checking.waiting]).toEqual([['He', 'new'], ['Ne', 'new'], ['Ar', 'new']])
  })

  it('has nothing waiting once every item is approved', () => {
    const checking = checkingOf(items, fieldsOf, stampsOf(items, fieldsOf))
    expect(checking.state).toBe('approved')
    expect(checking.waiting.size).toBe(0)
  })

  it('has only the new and the changed waiting after the files change', () => {
    const approved = stampsOf(items, fieldsOf)
    const later = [items[0], item('Ne', 'neon', { clue: 'new' }), items[2], item('Kr', 'krypton')]
    const checking = checkingOf(later, fieldsOf, approved)
    expect(checking.state).toBe('changed')
    expect([...checking.waiting]).toEqual([['Ne', 'changed'], ['Kr', 'new']])
  })

  it('does not wait for an item that was taken out', () => {
    const approved = stampsOf(items, fieldsOf)
    expect(checkingOf(items.slice(0, 2), fieldsOf, approved).state).toBe('approved')
  })

  it('treats a set approved with nothing in the record as approved before, not as unseen', () => {
    expect(checkingOf(items, fieldsOf, {}).state).toBe('changed')
  })
})
