import { useEffect, useMemo, useRef, useState } from 'react'
import { kindOf } from '../../core/answers/alternatives.ts'
import { canEditPrompt, draftOf, editFrom, withEdit, type ItemEdit, type ItemFields } from '../../core/sets/edit.ts'
import type { Deck, Item } from '../../core/sets/types.ts'
import { Confirm } from '../shared/Confirm.tsx'
import { PromptView } from '../study/PromptView.tsx'

interface Props {
  deck: Deck
  item: Item
  /** The question as the set's files give it. */
  original: ItemFields
  /** The change kept for it so far, if any. */
  edit: ItemEdit | undefined
  /** Its other answers that are turned off. */
  turnedOff: readonly string[]
  /** Keep a new edit and the answers turned off. An empty edit puts the files' version back. */
  onSave: (edit: ItemEdit, turnedOff: string[]) => void
  onClose: () => void
}

interface Row {
  /** Stays the same while the text is edited, so React keeps the field. */
  id: number
  text: string
  on: boolean
}

let nextRow = 0

/**
 * Everything about one question on one page: its prompt when it is words, its
 * main answer, the other answers it accepts, its clue and its explanation.
 * Changes are kept in the vault and laid over the set's files, which are left
 * as they are; "Use the set's version" takes them away again.
 */
export function EditScreen({ deck, item, original, edit, turnedOff, onSave, onClose }: Props) {
  const start = useMemo(() => draftOf(withEdit(original, edit)), [original, edit])
  const [src, setSrc] = useState(start.src)
  const [main, setMain] = useState(start.answers[0] ?? '')
  const [rows, setRows] = useState<Row[]>(() =>
    start.answers.slice(1).map((text) => ({ id: nextRow++, text, on: !turnedOff.includes(text) })),
  )
  const [clue, setClue] = useState(start.clue)
  const [explain, setExplain] = useState(start.explain)
  const [problems, setProblems] = useState<string[]>([])
  const [asking, setAsking] = useState(false)
  /** A row just added, which takes the typing the moment it appears. */
  const [added, setAdded] = useState<number | null>(null)
  const mainRef = useRef<HTMLInputElement>(null)

  const draft = { answers: [main, ...rows.map((row) => row.text)], clue, explain, src }
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(start) ||
    rows.some((row) => row.on === turnedOff.includes(row.text))
  const promptEditable = canEditPrompt(item.prompt)
  const preview: Item = promptEditable && item.prompt.type !== 'image' && item.prompt.type !== 'model3d'
    ? { ...item, prompt: { ...item.prompt, src: src || ' ' } }
    : item

  useEffect(() => {
    mainRef.current?.focus()
    mainRef.current?.select()
  }, [])

  const save = () => {
    const result = editFrom(original, draft, deck)
    if ('problems' in result) {
      setProblems(result.problems)
      return
    }
    const kept = new Set(result.edit.answers ?? original.answers)
    const off = rows.filter((row) => !row.on).map((row) => row.text.trim().replace(/\s+/g, ' ')).filter((text) => kept.has(text))
    onSave(result.edit, off)
    onClose()
  }

  const leave = () => {
    if (dirty) setAsking(true)
    else onClose()
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        leave()
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        event.stopPropagation()
        save()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  const update = (id: number, change: Partial<Row>) => setRows((all) => all.map((row) => (row.id === id ? { ...row, ...change } : row)))
  const whole: Item = { ...item, answers: [main, ...rows.map((row) => row.text)] }

  return (
    <main className="screen edit" data-arrow-nav>
      <header className="play-head">
        <button type="button" className="btn" onClick={leave}>
          Back
        </button>
        <h1 className="play-title">{deck.name} · Edit question</h1>
      </header>

      <div className="edit-prompt">
        <PromptView deck={deck} item={preview} slot="inline" className="edit-preview" />
        {!promptEditable && (
          <p className="note">
            {item.prompt.type === 'image' ? 'The picture' : 'The 3D part'} is chosen in the set's files. Everything else
            can be changed here.
          </p>
        )}
      </div>

      <form
        className="edit-form"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        {problems.length > 0 && (
          <div className="problem" role="alert">
            {problems.map((problem) => (
              <p key={problem}>{problem}</p>
            ))}
          </div>
        )}

        {promptEditable && (
          <label className="field">
            <span>{item.prompt.type === 'latex' ? 'Prompt (LaTeX)' : 'Prompt'}</span>
            <input value={src} spellCheck={false} onChange={(event) => setSrc(event.target.value)} />
          </label>
        )}

        <label className="field">
          <span>Main answer</span>
          <input ref={mainRef} value={main} spellCheck={false} onChange={(event) => setMain(event.target.value)} />
          <small>Shown in Copy and after a miss, and always accepted.</small>
        </label>

        <fieldset className="field edit-answers">
          <legend>Other answers</legend>
          {rows.length === 0 && <p className="note">None. Only the main answer is accepted.</p>}
          {rows.map((row, index) => {
            const kind = row.text.trim() ? kindOf(row.text.trim(), whole) : null
            return (
              <div key={row.id} className="edit-answer" data-off={!row.on || undefined}>
                <input
                  aria-label={`Other answer ${index + 1}`}
                  autoFocus={row.id === added}
                  value={row.text}
                  spellCheck={false}
                  onChange={(event) => update(row.id, { text: event.target.value })}
                />
                <span className="edit-kind">{kind === 'short' ? 'short form' : kind === 'other' ? 'other name' : ''}</span>
                <button
                  type="button"
                  className="switch"
                  role="switch"
                  aria-checked={row.on}
                  aria-label={`Accept ${row.text || 'this answer'}`}
                  onClick={() => update(row.id, { on: !row.on })}
                >
                  <span className="switch-knob" />
                  <span className="switch-label">{row.on ? 'Accepted' : 'Off'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  aria-label={`Remove ${row.text || 'this answer'}`}
                  onClick={() => setRows((all) => all.filter((other) => other.id !== row.id))}
                >
                  Remove
                </button>
              </div>
            )
          })}
          <button
            type="button"
            className="btn"
            onClick={() => {
              const id = nextRow++
              setRows((all) => [...all, { id, text: '', on: true }])
              setAdded(id)
            }}
          >
            Add an answer
          </button>
        </fieldset>

        <label className="field">
          <span>Clue</span>
          <input value={clue} onChange={(event) => setClue(event.target.value)} />
          <small>Shown in the Cue round beside the first letter.</small>
        </label>

        <label className="field">
          <span>Explanation</span>
          <input value={explain} onChange={(event) => setExplain(event.target.value)} />
          <small>Shown with the answer after a miss.</small>
        </label>

        <div className="edit-actions">
          <button type="submit" className="btn btn-primary">
            Save
          </button>
          <button type="button" className="btn" onClick={leave}>
            Cancel
          </button>
          {edit && (
            <button
              type="button"
              className="btn btn-quiet"
              title="Take away every change made here, and use the question as the set's files have it"
              onClick={() => {
                onSave({}, turnedOff.filter((answer) => original.answers.includes(answer)))
                onClose()
              }}
            >
              Use the set's version
            </button>
          )}
        </div>
        <p className="note">
          Changes are kept in this vault and laid over the set's files, which stay as they are. Your progress on the
          question is kept.
        </p>
      </form>

      {asking && (
        <Confirm
          title="Leave without saving?"
          action="Discard changes"
          busyLabel="Leaving…"
          onConfirm={async () => onClose()}
          onCancel={() => setAsking(false)}
        >
          <p>The changes made on this page will be lost.</p>
        </Confirm>
      )}
    </main>
  )
}
