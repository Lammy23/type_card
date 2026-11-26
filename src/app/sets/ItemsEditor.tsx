import { NativeSelect } from '../../lammy-kit/ui/native-select.tsx'
import { Input } from '../../lammy-kit/ui/input.tsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { freshId, joinAnswers, judge, openSet, splitAnswers, withList, type SetSource } from '../../core/sets/set-edit.ts'
import { MODEL_VIEWS, type Deck, type FieldKind } from '../../core/sets/types.ts'
import { IconButton } from '../../lammy-kit/icons.tsx'
import { plural } from './format.ts'
import { Button } from '../../lammy-kit/ui/button.tsx'

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

interface Props {
  deck: Deck
  /** The set's files as they were read. Absent where sets are not files. */
  source: SetSource | undefined
  /** Why the set cannot be changed here, or null when it can. */
  locked: string | null
  /** Write the changed files. `deck` is the set they make. */
  onSave: (after: SetSource, deck: Deck) => Promise<void>
  /** Ask for a picture and copy it into the set. Gives its path inside the set, or null. Absent where there is no folder. */
  onPickPicture: (() => Promise<string | null>) | null
}

/**
 * Drafts that are not on disk yet, by set: one with something still to fix,
 * or one left before it was written. They last until the app is closed, and
 * are dropped if the set's files change in the meantime.
 */
const unwritten = new Map<string, { rows: { key: number; entry: Json }[]; fresh: ReadonlySet<number>; deckJson: unknown; itemsJson: unknown }>()

/** How long after the last change a draft that checks is written. */
const SAVE_AFTER_MS = 600

/**
 * A set's items as a table that can be changed: a cell edited, a row added,
 * removed or moved. It edits the set's own files. A change is checked by the
 * app's loader as it is made and written a moment later if the set still
 * loads. If it does not, nothing is written and the rows at fault are marked,
 * so the file on disk is always a set the app can open.
 */
export function ItemsEditor({ deck, source, locked, onSave, onPickPicture }: Props) {
  const set = useMemo(() => (source ? openSet(source) : null), [source])
  // Each row keeps a key of its own, so a row that moves keeps its inputs and the focus in them.
  // A draft left unwritten the last time this set's table was open, if the files are still as they were then.
  const [held] = useState(() => {
    const draft = unwritten.get(deck.id)
    return draft && draft.deckJson === source?.deckJson && draft.itemsJson === source?.itemsJson ? draft : null
  })
  const nextKey = useRef(held ? Math.max(-1, ...held.rows.map((row) => row.key)) + 1 : 0)
  const keyed = (list: readonly Json[]) => list.map((entry) => ({ key: nextKey.current++, entry }))
  const [rows, setRows] = useState(() => held?.rows ?? keyed(set?.list ?? []))
  /** Rows added here and not yet written with an id of the person's choosing. Only these may change their id. */
  const [fresh, setFresh] = useState<ReadonlySet<number>>(held?.fresh ?? new Set())
  const [confirming, setConfirming] = useState<number | null>(null)
  const [state, setState] = useState<'saved' | 'saving' | 'failed'>('saved')
  const [failure, setFailure] = useState<string | null>(null)
  /** The files as this editor last knew them on disk: as read, or as it wrote them. */
  const onDisk = useRef(source)

  const list = useMemo(() => rows.map((row) => row.entry), [rows])
  // Where each picture the set already shows can be loaded from, by its path in the set.
  const urlOf = useMemo(() => {
    const urls = new Map<string, string>()
    const note = (prompt: { type: string; src?: string; url?: string }) => {
      if (prompt.type === 'image' && prompt.src && prompt.url) urls.set(prompt.src, prompt.url)
    }
    for (const item of deck.items) note(item.prompt)
    for (const record of deck.records ?? []) for (const value of Object.values(record.values)) note(value.prompt)
    return urls
  }, [deck])
  const judged = useMemo(() => (set ? judge(set, list) : null), [set, list])
  const after = useMemo(() => (set && onDisk.current ? withList(set, onDisk.current, list) : null), [set, list])
  const dirty = after !== null && onDisk.current !== undefined && (after.deckJson !== onDisk.current.deckJson || after.itemsJson !== onDisk.current.itemsJson)

  // What is not on disk yet is kept for as long as it is not, so going to another tab or set and back loses nothing.
  useEffect(() => {
    const base = onDisk.current
    if (dirty && base && !locked) unwritten.set(deck.id, { rows, fresh, deckJson: base.deckJson, itemsJson: base.itemsJson })
    else unwritten.delete(deck.id)
  }, [rows, fresh, dirty])

  // The files changed under the editor: an agent wrote the set, or the app read back what was saved here.
  useEffect(() => {
    if (!source || (source.deckJson === onDisk.current?.deckJson && source.itemsJson === onDisk.current?.itemsJson)) return
    const mine = after !== null && source.deckJson === after.deckJson && source.itemsJson === after.itemsJson
    onDisk.current = source
    // What is on disk is what is on screen: nothing to take up. Otherwise the file wins, unless something here is unsaved.
    if (mine || dirty) return
    setRows(keyed(openSet(source)?.list ?? []))
    setFresh(new Set())
  }, [source])

  // A draft the app can load is written a moment after the last change to it.
  useEffect(() => {
    if (locked || !dirty || !after || !judged?.deck || judged.errors.length > 0) return
    const made = judged.deck
    const timer = window.setTimeout(() => {
      setState('saving')
      onSave(after, made).then(
        () => {
          onDisk.current = after
          setFresh(new Set())
          setFailure(null)
          setState('saved')
        },
        (error: unknown) => {
          setFailure(error instanceof Error ? error.message : String(error))
          setState('failed')
        },
      )
    }, SAVE_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [after, dirty, judged, locked])

  if (!set || !source) {
    return <p className="note">{locked ?? 'This set has no list of items to change.'}</p>
  }

  const fields: [string, FieldKind][] | null = deck.fields ? Object.entries(deck.fields) : null
  const noun = fields ? 'record' : 'item'
  const change = (index: number, entry: Json) => setRows((all) => all.map((row, at) => (at === index ? { ...row, entry } : row)))
  const patch = (index: number, name: string, value: unknown) => {
    const entry = { ...rows[index].entry }
    if (value === undefined) delete entry[name]
    else entry[name] = value
    change(index, entry)
  }
  const move = (index: number, by: number) =>
    setRows((all) => {
      const to = index + by
      if (to < 0 || to >= all.length) return all
      const next = [...all]
      ;[next[index], next[to]] = [next[to], next[index]]
      return next
    })
  const add = () => {
    const id = freshId(list)
    const last = list.at(-1)
    // A new item shows the kind of thing the set's other items show.
    const kind = isObject(last?.prompt) && typeof last.prompt.type === 'string' ? last.prompt.type : 'text'
    const prompt = kind === 'model3d' ? { type: kind, targets: [''] } : { type: kind, src: '' }
    const row = { key: nextKey.current++, entry: (fields ? { id } : { id, answers: [''], prompt }) as Json }
    setRows((all) => [...all, row])
    setFresh((all) => new Set([...all, row.key]))
  }
  const pick = async (index: number, apply: (path: string) => void) => {
    if (!onPickPicture) return
    try {
      const path = await onPickPicture()
      if (path !== null) apply(path)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
      setState('failed')
    }
    void index
  }

  const input = (value: string, onChange: (value: string) => void, label: string, placeholder = '') => (
    <Input type="text" value={value} readOnly={locked !== null} aria-label={label} placeholder={placeholder} autoComplete="off" spellCheck={false} onChange={(event) => onChange(event.target.value)} />
  )
  const picture = (index: number, src: string, apply: (path: string) => void) => (
    <span className="items-picture">
      {urlOf.has(src) && <img className="items-thumb" src={urlOf.get(src)} alt="" />}
      <span className={src ? 'items-path' : 'items-path note'}>{src || 'no picture'}</span>
      {!locked && onPickPicture && (
        <Button variant="quiet" onClick={() => void pick(index, apply)}>
          {src ? 'Change' : 'Choose'}
        </Button>
      )}
    </span>
  )

  /** A cell of a plain item's row: what is shown. */
  const shown = (index: number, entry: Json) => {
    const prompt = isObject(entry.prompt) ? entry.prompt : {}
    if (prompt.type === 'image') return picture(index, text(prompt.src), (src) => patch(index, 'prompt', { ...prompt, src }))
    if (prompt.type === 'model3d') {
      // A 3D prompt is the parts of the scene to light up, and where to look from: first while studying, then in Recall.
      const targets = Array.isArray(prompt.targets) ? prompt.targets.filter((name): name is string => typeof name === 'string') : []
      const views = Array.isArray(prompt.views) ? prompt.views.filter((view): view is string => typeof view === 'string') : []
      const look = (at: number, view: string) => {
        const next = at === 0 ? [view, ...views.slice(1)] : [views[0] ?? '', view]
        const kept = next.filter(Boolean)
        const { views: _, ...rest } = prompt
        patch(index, 'prompt', kept.length > 0 && next[0] ? { ...rest, views: kept } : rest)
      }
      const view = (at: number, label: string) => (
        <NativeSelect value={views[at] ?? ''} disabled={locked !== null || (at === 1 && !views[0])} aria-label={label} onChange={(event) => look(at, event.target.value)}>
          <option value="">{at === 0 ? 'view: chosen by the app' : 'in Recall: the same'}</option>
          {MODEL_VIEWS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </NativeSelect>
      )
      return (
        <span className="items-model">
          {input(joinAnswers(targets), (next) => patch(index, 'prompt', { ...prompt, targets: /;\s*$/.test(next) ? [...splitAnswers(next), ''] : splitAnswers(next) }), 'Parts', 'mesh names; separate with ;')}
          {view(0, 'View while studying')}
          {view(1, 'View in Recall')}
        </span>
      )
    }
    return input(text(prompt.src), (src) => patch(index, 'prompt', { ...prompt, src }), 'Shown')
  }
  /** A cell of a record's row: one field. */
  const field = (index: number, entry: Json, name: string, kind: FieldKind) => {
    const value = entry[name]
    if (kind === 'image') return picture(index, text(value), (src) => patch(index, name, src))
    if (kind === 'latex') return input(text(value), (next) => patch(index, name, next.trim() === '' ? undefined : next), name)
    const answers = Array.isArray(value) ? value.filter((answer): answer is string => typeof answer === 'string') : typeof value === 'string' ? [value] : []
    return input(
      joinAnswers(answers),
      (next) => {
        // While a semicolon is being typed the text is kept as it is, so the caret does not jump.
        const split = /;\s*$/.test(next) ? [...splitAnswers(next), ''] : splitAnswers(next)
        patch(index, name, split.length === 0 ? undefined : split.length === 1 ? split[0] : split)
      },
      name,
    )
  }

  const problems = judged ? judged.errors.length + judged.warnings.length : 0
  return (
    <div className="items-editor">
      <div className="items-status">
        <p className="eyebrow" aria-live="polite">
          {plural(rows.length, noun)}
          {locked
            ? ''
            : judged && judged.errors.length > 0
              ? ` · not saved: ${plural(judged.errors.length, 'thing')} to fix`
              : state === 'failed'
                ? ' · could not be saved'
                : dirty || state === 'saving'
                  ? ' · saving'
                  : ` · saved in ${set.listIn}`}
        </p>
        {!locked && (
          <Button  onClick={add}>
            Add {fields ? 'a record' : 'an item'}
          </Button>
        )}
      </div>
      {locked && <p className="note">{locked}</p>}
      {(problems > 0 || failure) && (
        <ul className="items-problems">
          {failure && <li data-level="error">{failure}</li>}
          {judged?.errors.map((error) => (
            <li key={error} data-level="error">
              {error}
            </li>
          ))}
          {judged?.warnings.map((warning) => (
            <li key={warning.message}>{warning.message}</li>
          ))}
        </ul>
      )}

      <div className="scroll">
        <table className="items-table">
          <thead>
            <tr>
              <th scope="col">Id</th>
              {fields ? (
                fields.map(([name]) => (
                  <th key={name} scope="col">
                    {name}
                  </th>
                ))
              ) : (
                <>
                  <th scope="col">Shown</th>
                  <th scope="col">Typed</th>
                  <th scope="col">Also accepted</th>
                  <th scope="col">Clue</th>
                  <th scope="col">After a miss</th>
                </>
              )}
              {!locked && (
                <th scope="col">
                  <span className="visually-hidden">Move or remove</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, entry }, index) => {
              const answers = Array.isArray(entry.answers) ? entry.answers.filter((answer): answer is string => typeof answer === 'string') : []
              return (
                <tr key={key} data-item-id={text(entry.id)} data-problem={judged?.rows.has(index) || undefined}>
                  <td className="items-id">
                    {/* Progress is kept under the id, so only a row that has never been saved may change it. */}
                    {fresh.has(key) && !locked ? input(text(entry.id), (id) => patch(index, 'id', id), 'Id') : <span className="note">{text(entry.id)}</span>}
                  </td>
                  {fields ? (
                    fields.map(([name, kind]) => <td key={name}>{field(index, entry, name, kind)}</td>)
                  ) : (
                    <>
                      <td>{shown(index, entry)}</td>
                      <td>{input(answers[0] ?? '', (answer) => patch(index, 'answers', [answer, ...answers.slice(1)]), 'Typed')}</td>
                      <td>
                        {input(
                          joinAnswers(answers.slice(1)),
                          (next) => patch(index, 'answers', [answers[0] ?? '', ...(/;\s*$/.test(next) ? [...splitAnswers(next), ''] : splitAnswers(next))]),
                          'Also accepted',
                          'separate with ;',
                        )}
                      </td>
                      <td>{input(text(entry.clue), (clue) => patch(index, 'clue', clue === '' ? undefined : clue), 'Clue')}</td>
                      <td>{input(text(entry.explain), (explain) => patch(index, 'explain', explain === '' ? undefined : explain), 'After a miss')}</td>
                    </>
                  )}
                  {!locked && (
                    <td className="items-actions">
                      <IconButton icon="moveUp" label="Move up" className="btn btn-quiet btn-icon" disabled={index === 0} onClick={() => move(index, -1)} />
                      <IconButton icon="moveDown" label="Move down" className="btn btn-quiet btn-icon" disabled={index === rows.length - 1} onClick={() => move(index, 1)} />
                      {/* Removing takes two presses, the second on a button that says what it does. */}
                      {confirming === key ? (
                        <Button
                         
                          variant="danger"
                          onBlur={() => setConfirming(null)}
                          onClick={() => {
                            setRows((all) => all.filter((row) => row.key !== key))
                            setConfirming(null)
                          }}
                        >
                          Remove
                        </Button>
                      ) : (
                        <IconButton icon="delete" label={`Remove ${text(entry.id)}`} className="btn btn-quiet btn-icon" onClick={() => setConfirming(key)} />
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
