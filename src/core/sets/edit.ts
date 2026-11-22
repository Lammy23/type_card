import { normalizer } from '../answers/fold.ts'
import type { Deck, Item, Prompt } from './types.ts'

/**
 * A change to one question, kept apart from the set's files and laid over
 * them. Only what differs from the files is kept, so a field put back the way
 * the files have it is no longer an edit. `null` means a clue or explanation
 * the files have was removed.
 */
export interface ItemEdit {
  /** Every accepted answer, the main one first. */
  answers?: string[]
  clue?: string | null
  explain?: string | null
  /** The source of a text or LaTeX prompt. Pictures and 3D parts are chosen in the set's files. */
  src?: string
}

/** The parts of a question an edit can change, as the files give them. */
export interface ItemFields {
  answers: string[]
  clue?: string
  explain?: string
  prompt: Prompt
}

/** What the edit page holds while it is being filled in. */
export interface Draft {
  answers: string[]
  clue: string
  explain: string
  /** Only for text and LaTeX prompts. */
  src: string
}

/** A draft that starts from how a question stands now. */
export function draftOf(fields: ItemFields): Draft {
  return {
    answers: [...fields.answers],
    clue: fields.clue ?? '',
    explain: fields.explain ?? '',
    src: fields.prompt.type === 'text' || fields.prompt.type === 'latex' ? fields.prompt.src : '',
  }
}

/** Whether a question's prompt is words the edit page can change. */
export function canEditPrompt(prompt: Prompt): boolean {
  return prompt.type === 'text' || prompt.type === 'latex'
}

/**
 * Turn a filled-in draft into the edit to keep, measured against the files.
 * Answers are trimmed, empty ones dropped, and repeats of the same answer
 * kept once. Returns what is wrong instead if the draft cannot be kept.
 */
export function editFrom(original: ItemFields, draft: Draft, deck: Pick<Deck, 'fold'>): { edit: ItemEdit } | { problems: string[] } {
  const normalize = normalizer(deck.fold)
  const problems: string[] = []

  const answers: string[] = []
  const seen = new Set<string>()
  for (const raw of draft.answers) {
    const answer = raw.trim().replace(/\s+/g, ' ')
    if (!answer) continue
    const key = normalize(answer)
    if (!key) {
      problems.push(`"${answer}" has nothing to type in it.`)
      continue
    }
    if (seen.has(key)) continue
    seen.add(key)
    answers.push(answer)
  }
  if (!draft.answers[0]?.trim()) problems.unshift('The main answer cannot be empty.')
  if (canEditPrompt(original.prompt) && !draft.src.trim()) problems.push('The prompt cannot be empty.')
  if (problems.length > 0) return { problems }

  const edit: ItemEdit = {}
  if (answers.join('\u0000') !== original.answers.join('\u0000')) edit.answers = answers
  const clue = draft.clue.trim()
  if (clue !== (original.clue ?? '')) edit.clue = clue || null
  const explain = draft.explain.trim()
  if (explain !== (original.explain ?? '')) edit.explain = explain || null
  if (original.prompt.type === 'text' || original.prompt.type === 'latex') {
    const src = draft.src.trim()
    if (src !== original.prompt.src) edit.src = src
  }
  return { edit }
}

/** The question's fields with an edit laid over them. */
export function withEdit(original: ItemFields, edit: ItemEdit | undefined): ItemFields {
  if (!edit) return original
  const out: ItemFields = { ...original, answers: edit.answers ?? original.answers }
  if (edit.clue !== undefined) {
    if (edit.clue === null) delete out.clue
    else out.clue = edit.clue
  }
  if (edit.explain !== undefined) {
    if (edit.explain === null) delete out.explain
    else out.explain = edit.explain
  }
  if (edit.src !== undefined && (original.prompt.type === 'text' || original.prompt.type === 'latex')) {
    out.prompt = { ...original.prompt, src: edit.src }
  }
  return out
}

/** An item's editable fields as they stand. */
export function fieldsOf(item: Item): ItemFields {
  const fields: ItemFields = { answers: [...item.answers], prompt: { ...item.prompt } as Prompt }
  if (item.clue !== undefined) fields.clue = item.clue
  if (item.explain !== undefined) fields.explain = item.explain
  return fields
}
