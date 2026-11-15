import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A review mixes cards of words, pictures and 3D models, each with a width of
 * its own. Placed by a share of its own width, a small card beside a large
 * model slid under it. The cards either side must be placed from the middle
 * card's width instead.
 */
describe('the carousel stylesheet', () => {
  const css = readFileSync(join(import.meta.dirname, 'styles.css'), 'utf8')
  const slideRules = [...css.matchAll(/([^{}]*\.slide[^{}]*)\{([^{}]*)\}/g)].map((match) => ({
    selector: match[1].trim(),
    body: match[2],
  }))

  it('never moves a neighbour by a share of its own width', () => {
    const moved = slideRules.filter((rule) => /translateX\(/.test(rule.body))
    expect(moved.length).toBeGreaterThan(0)
    for (const rule of moved) expect(rule.body, rule.selector).not.toMatch(/translateX\([^;]*%/)
  })

  it('gives every kind of card one box in a review that mixes kinds', () => {
    const shared = /\n\.carousel\[data-shared\] \{([^}]*)\}/.exec(css)?.[1] ?? ''
    for (const scale of ['--text-scale', '--image-scale', '--model-scale']) expect(shared).toContain(`${scale}: var(--shared-scale)`)
    expect(shared).toMatch(/--slide-w: var\(--image-w\)/)
    expect(shared).toMatch(/--slide-h: var\(--image-h\)/)
  })

  it('works out each box where the shared scale can replace its own', () => {
    // On the carousel, not the pad: a custom property is worked out where it is declared.
    const pad = [...css.matchAll(/(?:^|\n)\s*\.pad \{([^}]*)\}/g)].map((match) => match[1]).join('\n')
    expect(pad).not.toMatch(/--(slide|image|model)-[wh]:/)
  })

  it('grows the words on a card by half of each step the card grows, never past the card', () => {
    expect(css).toMatch(/--words-grow: 0\.5;/)
    expect(css).toMatch(/--em-words: min\(var\(--em\), calc\(\(1 \+ \(var\(--text-scale, 1\) - 1\) \* var\(--words-grow\)\) \* 1px\)\);/)
    // Every size of the words on a card, and its ask, goes by --em-words. Only the answer under a card done goes by the card.
    const sized = [...css.matchAll(/([^{}]*)\{[^{}]*font-size: calc\([\d.]+ \* var\((--em[\w-]*)\)\)/g)].map((match) => [match[1].trim(), match[2]])
    expect(sized.length).toBeGreaterThan(5)
    for (const [selector, unit] of sized) expect(unit, selector).toBe(selector.endsWith('.slide-answer') ? '--em' : '--em-words')
  })

  it('places neighbours from the width of what is in the middle', () => {
    const slide = slideRules.find((rule) => rule.selector === '.slide')
    expect(slide?.body).toMatch(/--beside:\s*calc\(var\(--current-w\) \/ 2/)
    for (const centre of ['image', 'model', 'pair']) expect(css).toContain(`.carousel[data-current='${centre}']`)
  })
})
