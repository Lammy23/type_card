import { useEffect, useMemo, useState } from 'react'
import { contentFindings } from '../core/check.ts'
import type { ItemFields } from '../core/edit.ts'
import type { Checking, Waiting } from '../core/review.ts'
import type { CardType, Deck, FieldValue, Item, SetRecord } from '../core/types.ts'
import { plural } from './format.ts'
import { PromptView } from './PromptView.tsx'

interface Props {
  deck: Deck
  /** Which of the set's items are waiting to be looked over, and why. */
  checking: Checking
  /** Each item as the set's own files give it, before anything changed in the app. */
  original: (item: Item) => ItemFields
  onApprove: () => void
  onExit: () => void
}

const WAITING_NAME: Record<Waiting, string> = { new: 'New', changed: 'Changed' }

/**
 * A set laid out as a table for the person to read before it is taught.
 * Whoever wrote the set, a person or an agent, may have got a fact wrong, and
 * this is where that is caught: nothing new from the set is taught until
 * Approve is pressed.
 */
export function CheckScreen({ deck, checking, original, onApprove, onExit }: Props) {
  const unseen = checking.state === 'unseen'
  // A set seen for the first time shows everything. One that changed shows what changed.
  const [all, setAll] = useState(unseen)
  const rows = useMemo(
    () => deck.items.filter((item) => all || checking.waiting.has(item.id)).map((item) => ({ item, fields: original(item) })),
    [deck, checking, all, original],
  )
  const concerns = useMemo(() => contentFindings(deck).filter((finding) => finding.level === 'warning'), [deck])
  const waiting = checking.waiting.size
  // A set of records is read a record at a time: each fact once, however many cards ask about it.
  const records = useMemo(() => recordRows(deck, checking), [deck, checking])
  const shownRecords = records?.filter((row) => all || row.why !== undefined)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      if (event.key === 'Escape') onExit()
      // A focused button answers Enter itself.
      else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) onApprove()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onApprove, onExit])

  return (
    <main className="screen check-screen" data-arrow-nav>
      <header className="play-head">
        <button type="button" className="btn" onClick={onExit}>
          <kbd>Esc</kbd> Home
        </button>
        <h1 className="play-title">{deck.name} · Check</h1>
        <button type="button" className="btn btn-primary" id="check-approve" onClick={onApprove}>
          Approve {plural(waiting, 'item')} <kbd>Enter</kbd>
        </button>
      </header>

      <section className="check-about">
        <p className="eyebrow">{unseen ? 'New set' : `${plural(waiting, 'item')} new or changed`}</p>
        {deck.description && <p>{deck.description}</p>}
        <p className="note">Nothing here is taught until you approve it. A wrong answer in a set is learned as well as a right one.</p>
        <dl className="check-source">
          <dt className="eyebrow">Source</dt>
          <dd data-missing={deck.source ? undefined : true}>{deck.source || 'The set does not say where its facts came from.'}</dd>
        </dl>
        {concerns.length > 0 && (
          <div className="problem">
            <p>The checker has {concerns.length === 1 ? 'a question' : 'questions'} about this set:</p>
            <ul>
              {concerns.map((finding) => (
                <li key={finding.message}>{finding.message}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {!unseen && (
        <div className="toggle" role="group" aria-label="Items shown">
          <button type="button" className="btn" aria-pressed={!all} onClick={() => setAll(false)}>
            New or changed {waiting}
          </button>
          <button type="button" className="btn" aria-pressed={all} onClick={() => setAll(true)}>
            All {records ? plural(records.length, 'record') : deck.items.length}
          </button>
        </div>
      )}

      {deck.cards && shownRecords ? (
        <RecordTable deck={deck} cards={deck.cards} rows={shownRecords} unseen={unseen} />
      ) : (
      <div className="scroll">
        <table className="check-table">
          <thead>
            <tr>
              <th scope="col">Shown</th>
              <th scope="col">Typed</th>
              <th scope="col">Clue</th>
              <th scope="col">After a miss</th>
              <th scope="col">
                <span className="visually-hidden">Waiting</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, fields }) => {
              // In a new set every item is waiting, so marking each one would say nothing.
              const why = unseen ? undefined : checking.waiting.get(item.id)
              return (
                <tr key={item.id} data-item-id={item.id} data-waiting={why}>
                  <th scope="row">
                    <PromptView deck={deck} item={item} slot="inline" />
                    {fields.prompt.type === 'model3d' && <span className="check-parts">{fields.prompt.targets.join(', ')}</span>}
                  </th>
                  <td>
                    <span className="num">{fields.answers[0]}</span>
                    {fields.answers.length > 1 && <span className="check-also">also {fields.answers.slice(1).join(', ')}</span>}
                  </td>
                  <td>{fields.clue ?? <span className="note">none</span>}</td>
                  <td>{fields.explain ?? <span className="note">none</span>}</td>
                  <td>{why && <span className={why === 'new' ? 'chip chip-easy' : 'chip chip-hard'}>{WAITING_NAME[why]}</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      )}
    </main>
  )
}

interface RecordRow {
  record: SetRecord
  /** Why the record waits: every card of it is new, or some card of it is new or changed. */
  why: Waiting | undefined
}

/** A set of records as rows to check, or null for a set that is a plain list of items. */
function recordRows(deck: Deck, checking: Checking): RecordRow[] | null {
  if (!deck.records) return null
  return deck.records.map((record) => {
    const mine = deck.items.filter((item) => item.record === record.id)
    const reasons = mine.map((item) => checking.waiting.get(item.id)).filter((why) => why !== undefined)
    const why = reasons.length === 0 ? undefined : reasons.length === mine.length && reasons.every((reason) => reason === 'new') ? 'new' : 'changed'
    return { record, why }
  })
}

/**
 * The records of a set, one to a row and one field to a column, with the
 * kinds of card that are made from them listed above.
 */
function RecordTable({ deck, cards, rows, unseen }: { deck: Deck; cards: readonly CardType[]; rows: readonly RecordRow[]; unseen: boolean }) {
  const fields = useMemo(() => [...new Set((deck.records ?? []).flatMap((record) => Object.keys(record.values)))], [deck])
  return (
    <>
      <dl className="check-cards">
        <dt className="eyebrow">{plural(cards.length, 'kind')} of card from each record, taught in this order</dt>
        {cards.map((card) => (
          <dd key={card.id}>
            <b>{card.name}</b>: shows <span className="num">{card.show}</span>
            {card.ask ? ` with "${card.ask}"` : ''}, asks for <span className="num">{card.type}</span>
          </dd>
        ))}
      </dl>
      <div className="scroll">
        <table className="check-table">
          <thead>
            <tr>
              {fields.map((field) => (
                <th key={field} scope="col">
                  {field}
                </th>
              ))}
              <th scope="col">
                <span className="visually-hidden">Waiting</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ record, why }) => (
              <tr key={record.id} data-record-id={record.id} data-waiting={unseen ? undefined : why}>
                {fields.map((field) => (
                  <td key={field}>
                    <FieldCell deck={deck} id={`${record.id}.${field}`} value={record.values[field]} />
                  </td>
                ))}
                {/* In a new set every record is waiting, so marking each one would say nothing. */}
                <td>{!unseen && why && <span className={why === 'new' ? 'chip chip-easy' : 'chip chip-hard'}>{WAITING_NAME[why]}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** One field of one record: its words and any other answers, or its picture. */
function FieldCell({ deck, id, value }: { deck: Deck; id: string; value: FieldValue | undefined }) {
  // The renderers draw an item's prompt, so a field is dressed as one.
  const item = useMemo<Item | null>(() => (value ? { id, answers: value.answers ?? [''], prompt: value.prompt } : null), [id, value])
  if (!value || !item) return <span className="note">none</span>
  if (value.answers) {
    return (
      <>
        <span className="num">{value.answers[0]}</span>
        {value.answers.length > 1 && <span className="check-also">also {value.answers.slice(1).join(', ')}</span>}
      </>
    )
  }
  return <PromptView deck={deck} item={item} slot="inline" />
}
