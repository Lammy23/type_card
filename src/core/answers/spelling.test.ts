import { describe, expect, it } from 'vitest'
import { alternativesOf, kindOf } from './alternatives.ts'
import { Matcher } from './matcher.ts'
import { spellings, type SpellingRule } from './spelling.ts'
import { deck, item } from '../study/testing.ts'

const only = (...rules: SpellingRule[]) => new Set(rules)

describe('spellings', () => {
  it('writes Saint as St and St.', () => {
    expect(spellings('Saint Lucia', only('saint'))).toEqual(['Saint Lucia', 'St Lucia', 'St. Lucia'])
  })

  it('writes and as &', () => {
    expect(spellings('Trinidad and Tobago', only('and'))).toEqual(['Trinidad and Tobago', 'Trinidad & Tobago'])
  })

  it('leaves out a leading The, but not a The inside a name', () => {
    expect(spellings('The Gambia', only('the'))).toEqual(['The Gambia', 'Gambia'])
    expect(spellings('Isle of the Dead', only('the'))).toEqual(['Isle of the Dead'])
  })

  it('combines the rules that are on', () => {
    expect(spellings('Saint Kitts and Nevis', only('saint', 'and'))).toEqual([
      'Saint Kitts and Nevis',
      'St Kitts and Nevis',
      'St. Kitts and Nevis',
      'Saint Kitts & Nevis',
      'St Kitts & Nevis',
      'St. Kitts & Nevis',
    ])
  })

  it('does nothing with every rule off', () => {
    expect(spellings('Saint Kitts and Nevis', only())).toEqual(['Saint Kitts and Nevis'])
  })

  it('does not touch Saint inside another word', () => {
    expect(spellings('Saintes', only('saint'))).toEqual(['Saintes'])
  })
})

describe('Matcher with spelling rules', () => {
  const kitts = item('kn', 'Saint Kitts and Nevis')
  const gambia = item('gm', 'The Gambia')

  it('accepts the short spellings that are on', () => {
    const m = new Matcher(deck([kitts, gambia]))
    expect(m.check(kitts, 'st kitts & nevis')).toEqual({ outcome: 'clean' })
    expect(m.check(gambia, 'gambia')).toEqual({ outcome: 'clean' })
  })

  it('does not accept those that are off', () => {
    const m = new Matcher(deck([kitts, gambia]), { spelling: only('and') })
    expect(m.check(kitts, 'st kitts and nevis').outcome).not.toBe('clean')
    expect(m.check(kitts, 'saint kitts & nevis')).toEqual({ outcome: 'clean' })
    expect(m.check(gambia, 'gambia').outcome).not.toBe('clean')
  })

  it('keeps St and St. apart in a set with folding off only by the rule, not by chance', () => {
    const m = new Matcher(deck([item('sl', 'Saint Lucia')], { fold: false }))
    expect(m.check(item('sl', 'Saint Lucia'), 'St. Lucia')).toEqual({ outcome: 'clean' })
    expect(m.check(item('sl', 'Saint Lucia'), 'St Lucia')).toEqual({ outcome: 'clean' })
  })
})

describe('kinds of other answer', () => {
  const ba = item('ba', 'Bosnia and Herzegovina', 'Bosnia')
  const gb = item('gb', 'United Kingdom', 'UK', 'Great Britain', 'Britain')
  const us = item('us', 'United States', 'USA', 'United States of America', 'US', 'America')
  const mm = item('mm', 'Myanmar', 'Burma')
  const cd = item('cd', 'DR Congo', 'Democratic Republic of the Congo', 'DRC')

  it('calls a part of the full name a short form', () => {
    expect(kindOf('Bosnia', ba)).toBe('short')
    expect(kindOf('Britain', gb)).toBe('short')
    expect(kindOf('America', us)).toBe('short')
    expect(kindOf('Falklands', item('fk', 'Falkland Islands', 'Falklands'))).toBe('short')
    expect(kindOf('Northern Marianas', item('mp', 'Northern Mariana Islands', 'Northern Marianas'))).toBe('short')
  })

  it('calls initials a short form', () => {
    expect(kindOf('UK', gb)).toBe('short')
    expect(kindOf('USA', us)).toBe('short')
    expect(kindOf('US', us)).toBe('short')
    expect(kindOf('DRC', cd)).toBe('short')
  })

  it('calls a different name another name', () => {
    expect(kindOf('Burma', mm)).toBe('other')
    expect(kindOf('Holland', item('nl', 'Netherlands', 'Holland'))).toBe('other')
    expect(kindOf('Swaziland', item('sz', 'Eswatini', 'Swaziland'))).toBe('other')
    expect(kindOf('Macao', item('mo', 'Macau', 'Macao'))).toBe('other')
    expect(kindOf('Great Britain', gb)).toBe('other')
    expect(kindOf('Democratic Republic of the Congo', cd)).toBe('other')
  })

  it('lists every answer after the first', () => {
    expect(alternativesOf(ba)).toEqual([{ answer: 'Bosnia', kind: 'short' }])
    expect(alternativesOf(item('jp', 'Japan'))).toEqual([])
  })
})
