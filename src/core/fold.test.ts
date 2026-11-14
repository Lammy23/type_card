import { describe, expect, it } from 'vitest'
import { exact, fold } from './fold.ts'

describe('fold', () => {
  it('ignores case', () => {
    expect(fold('JaPaN')).toBe(fold('japan'))
  })

  it('ignores accents', () => {
    expect(fold('São Tomé and Príncipe')).toBe(fold('Sao Tome and Principe'))
    expect(fold('Curaçao')).toBe('curacao')
  })

  it('ignores punctuation and spaces, so the plan example matches', () => {
    expect(fold('cote d ivoire')).toBe(fold("Côte d'Ivoire"))
    expect(fold('cote divoire')).toBe(fold("Côte d'Ivoire"))
    expect(fold('  Guinea - Bissau ')).toBe(fold('guinea bissau'))
    expect(fold('St. Kitts & Nevis')).toBe('stkittsnevis')
  })

  it('spells out letters that do not decompose', () => {
    expect(fold('Straße')).toBe('strasse')
    expect(fold('Æsop')).toBe('aesop')
    expect(fold('Łódź')).toBe('lodz')
    expect(fold('Øresund')).toBe('oresund')
  })

  it('keeps digits and letters from other scripts', () => {
    expect(fold('7 × 8 = 56')).toBe('7856')
    expect(fold('Ελλάδα')).toBe('ελλαδα')
  })

  it('folds text with nothing to type down to nothing', () => {
    expect(fold(' - ! ')).toBe('')
  })
})

describe('exact', () => {
  it('keeps case, accents and punctuation', () => {
    expect(exact('Co')).not.toBe(exact('CO'))
    expect(exact('été')).not.toBe(exact('ete'))
    expect(exact('-5')).not.toBe(exact('5'))
  })

  it('still ignores stray spaces', () => {
    expect(exact('  carbon   monoxide ')).toBe('carbon monoxide')
  })

  it('treats composed and decomposed accents alike', () => {
    expect(exact('é')).toBe(exact('é'))
  })
})
