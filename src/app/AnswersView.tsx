import { useMemo } from 'react'
import { kindOf, type AlternativeKind } from '../core/alternatives.ts'
import type { Deck, Item } from '../core/types.ts'
import { PromptView } from './PromptView.tsx'
import { allAnswers } from './study.ts'

interface Props {
  deck: Deck
  /** Other answers turned off, by item id. */
  turnedOff: Record<string, string[]>
  onChange: (turnedOff: Record<string, string[]>) => void
}

interface Row {
  item: Item
  main: string
  others: { answer: string; kind: AlternativeKind; on: boolean }[]
}

const KIND_NAME: Record<AlternativeKind, { title: string; about: string }> = {
  short: { title: 'Short forms', about: 'Part of the full name, or its initials: Bosnia, UK, USA.' },
  other: { title: 'Other names', about: 'A different name, or another place with the same prompt: Burma, Holland.' },
}

/**
 * Every answer a set accepts beside each item's main one, and a switch for
 * each. Turning one off means the main answer has to be typed instead.
 */
export function AnswersView({ deck, turnedOff, onChange }: Props) {
  const rows = useMemo<Row[]>(
    () =>
      deck.items.flatMap((item) => {
        const all = allAnswers(item)
        if (all.length < 2) return []
        const off = new Set(turnedOff[item.id] ?? [])
        const whole = { ...item, answers: all }
        return [{ item, main: all[0], others: all.slice(1).map((answer) => ({ answer, kind: kindOf(answer, whole), on: !off.has(answer) })) }]
      }),
    [deck, turnedOff],
  )

  /** Turn some answers on or off, keeping the rest as they are. */
  const set = (changes: { itemId: string; answer: string; on: boolean }[]) => {
    const next: Record<string, string[]> = Object.fromEntries(Object.entries(turnedOff).map(([id, answers]) => [id, [...answers]]))
    for (const { itemId, answer, on } of changes) {
      const off = new Set(next[itemId] ?? [])
      if (on) off.delete(answer)
      else off.add(answer)
      next[itemId] = [...off]
    }
    onChange(next)
  }

  if (rows.length === 0) {
    return <p className="note">Every item in this set has one answer, so there is nothing to choose here.</p>
  }

  const kinds = (['short', 'other'] as const).map((kind) => {
    const all = rows.flatMap((row) => row.others.filter((other) => other.kind === kind).map((other) => ({ row, other })))
    return { kind, all, on: all.filter(({ other }) => other.on).length }
  })

  return (
    <div className="answers">
      <p className="note answers-about">
        Besides each item's main answer, this set accepts the answers below. Turn one off and the main answer has to be
        typed in full instead. Short spellings such as St for Saint apply to every set and are in Settings.
      </p>

      <div className="answer-kinds">
        {kinds
          .filter(({ all }) => all.length > 0)
          .map(({ kind, all, on }) => (
            <div key={kind} className="answer-kind">
              <div className="setting-text">
                <span>{KIND_NAME[kind].title}</span>
                <p>
                  {KIND_NAME[kind].about} {on} of {all.length} accepted.
                </p>
              </div>
              <div className="answer-kind-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={on === all.length}
                  onClick={() => set(all.map(({ row, other }) => ({ itemId: row.item.id, answer: other.answer, on: true })))}
                >
                  Accept all
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={on === 0}
                  onClick={() => set(all.map(({ row, other }) => ({ itemId: row.item.id, answer: other.answer, on: false })))}
                >
                  Accept none
                </button>
              </div>
            </div>
          ))}
      </div>

      <div className="scroll">
        <table className="answers-table">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Main answer</th>
              <th scope="col">Also accepted</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.item.id} data-item-id={row.item.id}>
                <th scope="row">
                  <PromptView deck={deck} item={row.item} slot="inline" />
                </th>
                <td className="num">{row.main}</td>
                <td>
                  <span className="answer-chips">
                    {row.others.map((other) => (
                      <button
                        key={other.answer}
                        type="button"
                        className="answer-chip"
                        data-kind={other.kind}
                        aria-pressed={other.on}
                        title={`${KIND_NAME[other.kind].title.replace(/s$/, '')}. ${other.on ? 'Accepted' : 'Not accepted'}: click to ${other.on ? 'turn off' : 'turn on'}.`}
                        onClick={() => set([{ itemId: row.item.id, answer: other.answer, on: !other.on }])}
                      >
                        {other.answer}
                      </button>
                    ))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
