import { describe, expect, it } from 'vitest'
import { draftOf, editFrom, fieldsOf, withEdit, type ItemFields } from './edit.ts'
import { item } from '../study/testing.ts'

const bosnia: ItemFields = {
  answers: ['Bosnia and Herzegovina', 'Bosnia'],
  explain: 'Two regions, one flag.',
  prompt: { type: 'text', src: 'BA' },
}

describe('editing a question', () => {
  it('keeps nothing when nothing changed', () => {
    expect(editFrom(bosnia, draftOf(bosnia), { fold: true })).toEqual({ edit: {} })
  })

  it('keeps only the fields that differ from the files', () => {
    const draft = { ...draftOf(bosnia), clue: '  Balkans ', answers: ['Bosnia and Herzegovina', 'Bosnia', 'BiH'] }
    expect(editFrom(bosnia, draft, { fold: true })).toEqual({
      edit: { clue: 'Balkans', answers: ['Bosnia and Herzegovina', 'Bosnia', 'BiH'] },
    })
  })

  it('records an explanation taken away as null', () => {
    expect(editFrom(bosnia, { ...draftOf(bosnia), explain: '' }, { fold: true })).toEqual({ edit: { explain: null } })
  })

  it('trims answers, drops empty ones and keeps repeats once', () => {
    const draft = { ...draftOf(bosnia), answers: [' Bosnia and  Herzegovina ', '', 'Bosnia', 'BOSNIA', 'bosnia!'] }
    expect(editFrom(bosnia, draft, { fold: true })).toEqual({ edit: {} })
  })

  it('refuses an empty main answer, an answer with nothing to type, and an empty prompt', () => {
    expect(editFrom(bosnia, { ...draftOf(bosnia), answers: ['  ', 'Bosnia'] }, { fold: true })).toEqual({
      problems: ['The main answer cannot be empty.'],
    })
    expect(editFrom(bosnia, { ...draftOf(bosnia), answers: ['Bosnia and Herzegovina', '—'] }, { fold: true })).toEqual({
      problems: ['"—" has nothing to type in it.'],
    })
    expect(editFrom(bosnia, { ...draftOf(bosnia), src: ' ' }, { fold: true })).toEqual({
      problems: ['The prompt cannot be empty.'],
    })
  })

  it('changes the source of a text or LaTeX prompt, never a picture', () => {
    expect(editFrom(bosnia, { ...draftOf(bosnia), src: 'BIH' }, { fold: true })).toEqual({ edit: { src: 'BIH' } })
    const flag: ItemFields = { answers: ['Japan'], prompt: { type: 'image', src: 'img/jp.svg' } }
    expect(editFrom(flag, { ...draftOf(flag), src: 'img/other.svg' }, { fold: true })).toEqual({ edit: {} })
  })

  it('lays an edit over the files, leaving alone what it does not change', () => {
    const edited = withEdit(bosnia, { clue: 'Balkans', explain: null, src: 'BIH' })
    expect(edited).toEqual({ answers: bosnia.answers, clue: 'Balkans', prompt: { type: 'text', src: 'BIH' } })
    expect(withEdit(bosnia, undefined)).toBe(bosnia)
    expect(bosnia.explain).toBe('Two regions, one flag.')
  })

  it('reads the fields of an item', () => {
    expect(fieldsOf({ ...item('jp', 'Japan', 'Nippon'), clue: 'rising sun' })).toEqual({
      answers: ['Japan', 'Nippon'],
      clue: 'rising sun',
      prompt: { type: 'text', src: 'jp' },
    })
  })
})
