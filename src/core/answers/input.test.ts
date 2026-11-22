import { describe, expect, it } from 'vitest'
import { CardInput, PAUSE_MS, type InputResult } from './input.ts'
import { Matcher } from './matcher.ts'
import { deck, item } from '../study/testing.ts'
import type { Deck, Item, Stage } from '../sets/types.ts'

const niger = item('ne', 'Niger')
const nigeria = item('ng', 'Nigeria')
const mali = item('ml', 'Mali')
const ivory = item('ci', "Côte d'Ivoire", 'Ivory Coast')
const flags = deck([niger, nigeria, mali, ivory])

function card(target: Item, stage: Stage, from: Deck = flags): CardInput {
  return new CardInput(new Matcher(from), target, stage, 0)
}

/** Press keys one at a time, the way the answer line reports them. */
function type(input: CardInput, keys: string, at = 0): InputResult {
  let result: InputResult = { type: 'none' }
  for (const key of keys) result = input.setText(input.buffer + key, at)
  return result
}

function backspace(input: CardInput, at = 0): InputResult {
  return input.setText(input.buffer.slice(0, -1), at)
}

describe('Copy: the answer is shown and wrong keys are blocked', () => {
  it('blocks a wrong key and leaves the text alone', () => {
    const input = card(mali, 'copy')
    expect(type(input, 'x')).toEqual({ type: 'rejected' })
    expect(input.buffer).toBe('')
    expect(type(input, 'm')).toEqual({ type: 'none' })
    expect(type(input, 'x')).toEqual({ type: 'rejected' })
    expect(input.buffer).toBe('M')
  })

  it('advances on the last letter, with no Enter', () => {
    const input = card(mali, 'copy')
    expect(type(input, 'mal')).toEqual({ type: 'none' })
    const result = type(input, 'i')
    expect(result.type).toBe('done')
    if (result.type === 'done') {
      expect(result.attempt).toMatchObject({ stage: 'copy', outcome: 'clean', typed: 'Mali' })
    }
  })

  it('shows the answer as written, whatever case or accents were typed', () => {
    const input = card(ivory, 'copy')
    type(input, 'COTE')
    expect(input.buffer).toBe('Côte')
  })

  it('lets spaces and punctuation be typed or skipped', () => {
    const typedOut = card(ivory, 'copy')
    type(typedOut, "cote d'")
    expect(typedOut.buffer).toBe("Côte d'")
    expect(type(typedOut, 'ivoire').type).toBe('done')

    const skipped = card(ivory, 'copy')
    type(skipped, 'coted')
    expect(skipped.buffer).toBe('Côte d')
    type(skipped, 'i')
    expect(skipped.buffer).toBe("Côte d'I")
    expect(type(skipped, 'voire').type).toBe('done')
  })

  it('blocks a space where the answer has none', () => {
    const input = card(mali, 'copy')
    type(input, 'ma')
    expect(type(input, ' ')).toEqual({ type: 'rejected' })
    expect(input.buffer).toBe('Ma')
  })

  it('finishes on the last letter even when punctuation follows it', () => {
    const saint = item('st', 'St.')
    const input = card(saint, 'copy', deck([saint]))
    const result = type(input, 'st')
    expect(result.type).toBe('done')
    expect(input.buffer).toBe('St.')
  })

  it('accepts the spelled-out form of a letter like ß', () => {
    const street = item('street', 'Straße')
    const input = card(street, 'copy', deck([street]))
    expect(type(input, 'strasse').type).toBe('done')
  })

  it('ignores backspace and Enter', () => {
    const input = card(mali, 'copy')
    type(input, 'ma')
    expect(backspace(input)).toEqual({ type: 'none' })
    expect(input.buffer).toBe('Ma')
    expect(input.enter(0)).toEqual({ type: 'none' })
    expect(input.mode).toBe('copy')
  })

  it('wants every character when folding is off', () => {
    const cobalt = item('cobalt', 'Co')
    const input = card(cobalt, 'copy', deck([cobalt], { fold: false }))
    expect(type(input, 'c')).toEqual({ type: 'rejected' })
    expect(type(input, 'C')).toEqual({ type: 'none' })
    expect(type(input, 'O')).toEqual({ type: 'rejected' })
    expect(type(input, 'o').type).toBe('done')
  })
})

describe('Cue and Recall: free typing', () => {
  it('advances the moment the text matches, with no Enter', () => {
    const input = card(mali, 'recall')
    expect(type(input, 'mal')).toEqual({ type: 'none' })
    const result = type(input, 'i')
    expect(result.type).toBe('done')
    if (result.type === 'done') expect(result.attempt.outcome).toBe('clean')
  })

  it('gives no feedback on wrong text until Enter', () => {
    const input = card(mali, 'recall')
    expect(type(input, 'chadd')).toEqual({ type: 'none' })
    expect(input.buffer).toBe('chadd')
    expect(input.mode).toBe('free')
  })

  it('costs nothing to fix a typo before matching', () => {
    const input = card(mali, 'cue')
    type(input, 'malo')
    backspace(input)
    const result = type(input, 'i')
    expect(result.type).toBe('done')
    if (result.type === 'done') {
      expect(result.attempt).toMatchObject({ stage: 'cue', outcome: 'clean', keystrokes: 5, backspaces: 1 })
    }
  })

  it('accepts an alias', () => {
    expect(type(card(ivory, 'recall'), 'ivory coast').type).toBe('done')
  })

  it('reads Enter on nothing as not knowing', () => {
    const input = card(mali, 'recall')
    const result = input.enter(4_000)
    expect(result.type).toBe('missed')
    if (result.type === 'missed') {
      expect(result.attempt).toMatchObject({ outcome: 'blank', typed: '', firstKeyMs: null, totalMs: 4_000 })
    }
  })

  it('reads Enter one edit away as a near miss', () => {
    const input = card(nigeria, 'recall')
    type(input, 'nigera')
    const result = input.enter(0)
    expect(result.type === 'missed' && result.attempt.outcome).toBe('near')
  })

  it('reads Enter on anything else as wrong', () => {
    const input = card(mali, 'recall')
    type(input, 'chad')
    const result = input.enter(0)
    expect(result.type === 'missed' && result.attempt.outcome).toBe('wrong')
  })

  it('ends the attempt at once when another item\'s name is typed in full', () => {
    const input = card(mali, 'recall')
    const result = type(input, 'nigeria')
    expect(result.type).toBe('missed')
    if (result.type === 'missed') {
      expect(result.attempt).toMatchObject({ outcome: 'confusion', typed: 'nigeria', confusedWith: 'ng' })
      expect(result.miss.other).toBe(nigeria)
    }
  })

  it('reads Enter on a sibling\'s name as a mix-up', () => {
    const input = card(nigeria, 'recall')
    expect(type(input, 'niger')).toEqual({ type: 'none' })
    const result = input.enter(0)
    expect(result.type === 'missed' && result.attempt.confusedWith).toBe('ne')
  })

  it('stops text growing without limit', () => {
    const input = card(mali, 'recall')
    type(input, 'x'.repeat(200))
    expect(input.buffer.length).toBe(32)
  })
})

describe('Names that start other names', () => {
  it('waits for a pause before accepting', () => {
    const input = card(niger, 'recall')
    expect(type(input, 'niger', 1_000)).toEqual({ type: 'none' })
    expect(input.pendingUntil).toBe(1_000 + PAUSE_MS)
    expect(input.tick(1_000 + PAUSE_MS - 1)).toEqual({ type: 'none' })
    const result = input.tick(1_000 + PAUSE_MS)
    expect(result.type).toBe('done')
    if (result.type === 'done') expect(result.attempt.totalMs).toBe(1_000 + PAUSE_MS)
  })

  it('accepts at once on Enter', () => {
    const input = card(niger, 'recall')
    type(input, 'niger')
    expect(input.enter(10).type).toBe('done')
  })

  it('does not accept if the typing carries on into the wrong name', () => {
    const input = card(niger, 'recall')
    type(input, 'niger', 1_000)
    expect(type(input, 'i', 1_200)).toEqual({ type: 'none' })
    expect(input.pendingUntil).toBeNull()
    expect(input.tick(5_000)).toEqual({ type: 'none' })
    const result = type(input, 'a', 1_400)
    expect(result.type === 'missed' && result.attempt.confusedWith).toBe('ng')
  })

  it('starts the wait again after each change', () => {
    const input = card(niger, 'recall')
    type(input, 'niger', 1_000)
    type(input, 'x', 1_100)
    backspace(input, 1_300)
    expect(input.pendingUntil).toBe(1_300 + PAUSE_MS)
  })

  it('waits before calling a mix-up that could still grow into another name', () => {
    const input = card(mali, 'recall')
    expect(type(input, 'niger', 0)).toEqual({ type: 'none' })
    const result = input.tick(PAUSE_MS)
    expect(result.type === 'missed' && result.attempt.confusedWith).toBe('ne')
  })
})

describe('After a miss: the answer is shown and retyped once', () => {
  function missed(): CardInput {
    const input = card(mali, 'recall')
    type(input, 'chad')
    input.enter(0)
    return input
  }

  it('switches to guided typing with an empty line', () => {
    const input = missed()
    expect(input.mode).toBe('fix')
    expect(input.buffer).toBe('')
    expect(input.miss).toMatchObject({ outcome: 'wrong', typed: 'chad', other: null })
  })

  it('blocks wrong keys and finishes on the last letter', () => {
    const input = missed()
    expect(type(input, 'c')).toEqual({ type: 'rejected' })
    expect(type(input, 'mal')).toEqual({ type: 'none' })
    expect(type(input, 'i')).toEqual({ type: 'fixed' })
  })

  it('ignores Enter, so the answer cannot be skipped', () => {
    const input = missed()
    expect(input.enter(0)).toEqual({ type: 'none' })
    expect(input.mode).toBe('fix')
  })
})

describe('Timing', () => {
  it('measures time to the first key and total time from when the card appeared', () => {
    const input = new CardInput(new Matcher(flags), mali, 'recall', 10_000)
    input.setText('m', 11_500)
    input.setText('ma', 11_700)
    input.setText('mal', 11_900)
    const result = input.setText('mali', 12_250)
    expect(result.type).toBe('done')
    if (result.type === 'done') {
      expect(result.attempt).toMatchObject({ firstKeyMs: 1_500, totalMs: 2_250, keystrokes: 4, backspaces: 0 })
    }
  })
})

describe('Auto-check off: every card waits for Enter', () => {
  function manual(target: Item, stage: Stage): CardInput {
    return new CardInput(new Matcher(flags), target, stage, 0, { autoCheck: false })
  }

  it('does not move on when the text matches', () => {
    const input = manual(mali, 'recall')
    expect(type(input, 'mali')).toEqual({ type: 'none' })
    expect(input.buffer).toBe('mali')
    const result = input.enter(500)
    expect(result.type).toBe('done')
    if (result.type === 'done') expect(result.attempt).toMatchObject({ outcome: 'clean', totalMs: 500 })
  })

  it('does not call a mix-up or wait out a pause until Enter', () => {
    const input = manual(mali, 'recall')
    expect(type(input, 'nigeria')).toEqual({ type: 'none' })
    expect(input.pendingUntil).toBeNull()
    const result = input.enter(0)
    expect(result.type === 'missed' && result.attempt.confusedWith).toBe('ng')

    const niger = manual(item('ne', 'Niger'), 'recall')
    type(niger, 'niger')
    expect(niger.pendingUntil).toBeNull()
    expect(niger.tick(10_000)).toEqual({ type: 'none' })
  })

  it('still blocks wrong keys in Copy, and waits for Enter at the end', () => {
    const input = manual(mali, 'copy')
    expect(type(input, 'x')).toEqual({ type: 'rejected' })
    expect(type(input, 'mali')).toEqual({ type: 'none' })
    expect(input.buffer).toBe('Mali')
    expect(input.enter(0).type).toBe('done')
  })

  it('ignores Enter on a copy that is not finished', () => {
    const input = manual(mali, 'copy')
    type(input, 'ma')
    expect(input.enter(0)).toEqual({ type: 'none' })
  })

  it('waits for Enter after retyping a missed answer', () => {
    const input = manual(mali, 'recall')
    input.enter(0)
    expect(input.mode).toBe('fix')
    expect(type(input, 'mali')).toEqual({ type: 'none' })
    expect(input.enter(0)).toEqual({ type: 'fixed' })
  })
})
