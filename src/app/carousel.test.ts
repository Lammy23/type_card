import { describe, expect, it } from 'vitest'
import type { SlotCard } from '../core/study/session.ts'
import { deck } from '../core/study/testing.ts'
import type { Item, Prompt } from '../core/sets/types.ts'
import { getSettings, MODEL_SIZES, TEXT_SIZES, textScale, updateSettings } from '../settings.ts'
import { problemWith, resolveShortcuts } from '../shortcuts.ts'
import { centreOf, sharedScale, sizeKindOf, twinsOf } from './study/slides.ts'

const image: Prompt = { type: 'image', src: 'img/td.svg' }
const words: Prompt = { type: 'text', src: 'W' }
const model: Prompt = { type: 'model3d', targets: ['Cube'] }

function itemOf(prompt: Prompt, lookalikes?: string[]): Item {
  return { id: 'x', answers: ['x'], prompt, lookalikes }
}

function around(current: Item, beside: Item = itemOf(words)): SlotCard[] {
  const set = deck([current, beside])
  return [
    { deck: set, item: beside, key: 0, stage: 'recall', slot: 'prev' },
    { deck: set, item: current, key: 1, stage: 'recall', slot: 'current' },
    { deck: set, item: beside, key: 2, stage: 'recall', slot: 'next' },
  ]
}

describe('the "Not this one" pictures', () => {
  it('are shown for a picture with lookalikes, and only for a picture', () => {
    expect(twinsOf(itemOf(image, ['ro']))).toBe(1)
    expect(twinsOf(itemOf(image, ['ro', 'mc']))).toBe(2)
    expect(twinsOf(itemOf(image))).toBe(0)
    expect(twinsOf(itemOf(words, ['ro']))).toBe(0)
  })

  it('are set beside the picture only when comparing, and only where there is something to compare', () => {
    expect(centreOf(around(itemOf(image, ['ro'])), false)).toBe('image')
    expect(centreOf(around(itemOf(image, ['ro'])), true)).toBe('pair')
    expect(centreOf(around(itemOf(image)), true)).toBe('image')
    expect(centreOf(around(itemOf(words)), true)).toBe('card')
  })

  it('have a key of their own that types nothing and is free', () => {
    const keys = resolveShortcuts({})
    expect(keys.compare).toBe('ArrowUp')
    expect(problemWith(keys.compare, 'compare', keys)).toBeNull()
  })
})

describe('one size for a review that mixes kinds', () => {
  const latex: Prompt = { type: 'latex', src: '19 \\times 20' }
  const scales = { card: 1, image: 1.25, model: 1.8 }

  it('sorts prompts by the setting that sizes them', () => {
    expect([words, latex, image, model].map(sizeKindOf)).toEqual(['card', 'card', 'image', 'model'])
  })

  it('draws a mixed review at the largest size among the kinds in it', () => {
    expect(sharedScale('review', [words, model], scales)).toBe(1.8)
    expect(sharedScale('review', [words, latex, image], scales)).toBe(1.25)
    expect(sharedScale('review', [image, model, words], { card: 1.8, image: 0.8, model: 1 })).toBe(1.8)
  })

  it('leaves a review of one kind, and every other sitting, at each kind\'s own size', () => {
    // Words and sums are both cards of text, so a review of the two is one kind.
    expect(sharedScale('review', [words, latex, words], scales)).toBeNull()
    expect(sharedScale('review', [model, model], scales)).toBeNull()
    for (const kind of ['lesson', 'pretest', 'speedrun'] as const) expect(sharedScale(kind, [words, model], scales)).toBeNull()
  })
})

describe('the card size setting', () => {
  it('starts at Medium and goes in the same steps as pictures and models', () => {
    expect(getSettings().textSize).toBe(1)
    expect(textScale()).toBe(1)
    expect(TEXT_SIZES).toEqual(MODEL_SIZES)
  })

  it('gives the scale of the step chosen', () => {
    updateSettings({ textSize: TEXT_SIZES.length - 1 })
    expect(textScale()).toBe(1.8)
    updateSettings({ textSize: 1 })
  })
})

describe('what stands in the middle of the carousel', () => {
  it('is named by the current card, whatever is beside it', () => {
    expect(centreOf(around(itemOf(model), itemOf(words)), false)).toBe('model')
    expect(centreOf(around(itemOf(words), itemOf(model)), false)).toBe('card')
    expect(centreOf(around(itemOf(image), itemOf(model)), false)).toBe('image')
    expect(centreOf([], false)).toBe('card')
  })
})
