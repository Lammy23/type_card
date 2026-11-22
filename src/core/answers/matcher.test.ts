import { describe, expect, it } from 'vitest'
import { Matcher } from './matcher.ts'
import { deck, item } from '../study/testing.ts'

const niger = item('ne', 'Niger')
const nigeria = item('ng', 'Nigeria')
const mali = item('ml', 'Mali')
const usa = item('us', 'United States', 'USA', 'United States of America')
const ivory = item('ci', "Côte d'Ivoire", 'Ivory Coast')
const flags = new Matcher(deck([niger, nigeria, mali, usa, ivory]))

describe('Matcher.live: text still being typed', () => {
  it('says nothing about text that matches no answer', () => {
    expect(flags.live(mali, '')).toEqual({ kind: 'none' })
    expect(flags.live(mali, 'ma')).toEqual({ kind: 'none' })
    expect(flags.live(mali, 'malx')).toEqual({ kind: 'none' })
  })

  it('accepts a match at once', () => {
    expect(flags.live(mali, 'mali')).toEqual({ kind: 'match', settle: 'now' })
  })

  it('matches after folding', () => {
    expect(flags.live(ivory, 'cote d ivoire')).toEqual({ kind: 'match', settle: 'now' })
    expect(flags.live(ivory, 'COTE DIVOIRE')).toEqual({ kind: 'match', settle: 'now' })
  })

  it('accepts every listed alias', () => {
    expect(flags.live(usa, 'usa').kind).toBe('match')
    expect(flags.live(usa, 'united states of america').kind).toBe('match')
    expect(flags.live(ivory, 'ivory coast').kind).toBe('match')
  })

  it('makes a name that starts a sibling name wait', () => {
    expect(flags.live(niger, 'niger')).toEqual({ kind: 'match', settle: 'pause' })
    expect(flags.live(nigeria, 'nigeria')).toEqual({ kind: 'match', settle: 'now' })
  })

  it('waits when the answer begins a longer answer of the same item, so the longer one is not cut off', () => {
    // "United States" begins "United States of America".
    expect(flags.live(usa, 'united states')).toEqual({ kind: 'match', settle: 'pause' })
    expect(flags.live(usa, 'usa')).toEqual({ kind: 'match', settle: 'now' })
    expect(flags.live(usa, 'united states of america')).toEqual({ kind: 'match', settle: 'now' })
  })

  it('accepts a short form after the pause, and the full name when typed on', () => {
    const bosnia = item('ba', 'Bosnia and Herzegovina', 'Bosnia')
    const m = new Matcher(deck([bosnia]))
    expect(m.live(bosnia, 'bosnia')).toEqual({ kind: 'match', settle: 'pause' })
    expect(m.live(bosnia, 'bosnia and')).toEqual({ kind: 'none' })
    expect(m.live(bosnia, 'bosnia and herzegovina')).toEqual({ kind: 'match', settle: 'now' })
  })

  it('ends the attempt when another item\'s full name is typed', () => {
    expect(flags.live(mali, 'nigeria')).toEqual({ kind: 'confusion', other: nigeria, settle: 'now' })
  })

  it('waits before calling a mix-up when the text could still grow into another name', () => {
    expect(flags.live(mali, 'niger')).toEqual({ kind: 'confusion', other: niger, settle: 'pause' })
  })

  it('does not call a mix-up on the way to the right answer', () => {
    expect(flags.live(nigeria, 'niger')).toEqual({ kind: 'none' })
  })

  it('leaves mix-ups to Enter when the set asks for that', () => {
    const patient = new Matcher(deck([niger, nigeria, mali], { mixups: 'enter' }))
    expect(patient.live(mali, 'nigeria')).toEqual({ kind: 'none' })
    expect(patient.check(mali, 'nigeria')).toEqual({ outcome: 'confusion', other: nigeria })
  })
})

describe('Matcher.live: items that share an answer', () => {
  const a = item('3x4', '12')
  const b = item('4x3', '12')
  const c = item('2x6', '12')
  const d = item('10x12', '120')
  const e = item('2x2', '4')
  const f = item('5x8', '40')
  const tables = new Matcher(deck([a, b, c, d, e, f], { mixups: 'enter' }))

  it('never treats a shared answer as a mix-up', () => {
    expect(tables.live(a, '12').kind).toBe('match')
    expect(tables.check(b, '12')).toEqual({ outcome: 'clean' })
  })

  it('waits when the answer begins a longer one', () => {
    expect(tables.live(a, '12')).toEqual({ kind: 'match', settle: 'pause' })
    expect(tables.live(e, '4')).toEqual({ kind: 'match', settle: 'pause' })
    expect(tables.live(d, '120')).toEqual({ kind: 'match', settle: 'now' })
  })
})

describe('Matcher.check: Enter was pressed', () => {
  it('reads empty text as not knowing', () => {
    expect(flags.check(mali, '')).toEqual({ outcome: 'blank' })
    expect(flags.check(mali, '   ')).toEqual({ outcome: 'blank' })
  })

  it('passes an accepted answer', () => {
    expect(flags.check(niger, 'Niger')).toEqual({ outcome: 'clean' })
    expect(flags.check(usa, 'u.s.a.')).toEqual({ outcome: 'clean' })
  })

  it('names the item that was typed instead', () => {
    expect(flags.check(nigeria, 'niger')).toEqual({ outcome: 'confusion', other: niger })
  })

  it('calls one edit a near miss', () => {
    expect(flags.check(nigeria, 'nigerai')).toEqual({ outcome: 'near' })
    expect(flags.check(nigeria, 'nigera')).toEqual({ outcome: 'near' })
    expect(flags.check(mali, 'malli')).toEqual({ outcome: 'near' })
  })

  it('allows two edits from 9 letters up, and only one below', () => {
    const long = item('x', 'Kazakhstan')
    const short = item('y', 'Portugal')
    const m = new Matcher(deck([long, short]))
    expect(m.check(long, 'kazakstann')).toEqual({ outcome: 'near' })
    expect(m.check(long, 'kasakstann')).toEqual({ outcome: 'wrong' })
    expect(m.check(short, 'portugl')).toEqual({ outcome: 'near' })
    expect(m.check(short, 'protugl')).toEqual({ outcome: 'wrong' })
  })

  it('allows no slips in answers of three characters or fewer', () => {
    const m = new Matcher(deck([item('7x8', '56'), item('uk', 'UK')]))
    expect(m.check(item('7x8', '56'), '57')).toEqual({ outcome: 'wrong' })
    expect(m.check(item('uk', 'UK'), 'uj')).toEqual({ outcome: 'wrong' })
  })

  it('measures a near miss against the closest alias', () => {
    expect(flags.check(ivory, 'ivory cost')).toEqual({ outcome: 'near' })
  })

  it('calls everything else wrong', () => {
    expect(flags.check(mali, 'chad')).toEqual({ outcome: 'wrong' })
  })
})

describe('Matcher with folding off', () => {
  const cobalt = item('cobalt', 'Co')
  const monoxide = item('monoxide', 'CO')
  const symbols = new Matcher(deck([cobalt, monoxide], { fold: false }))

  it('keeps case apart', () => {
    expect(symbols.live(cobalt, 'Co')).toEqual({ kind: 'match', settle: 'now' })
    expect(symbols.live(cobalt, 'CO')).toEqual({ kind: 'confusion', other: monoxide, settle: 'now' })
    expect(symbols.check(cobalt, 'co')).toEqual({ outcome: 'wrong' })
  })

  it('keeps accents apart', () => {
    const m = new Matcher(deck([item('summer', 'été')], { fold: false }))
    expect(m.check(item('summer', 'été'), 'ete')).toEqual({ outcome: 'wrong' })
    expect(m.check(item('summer', 'été'), 'été')).toEqual({ outcome: 'clean' })
  })
})
