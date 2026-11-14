import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { Memory } from '../core/memory.ts'
import { MASTERED_INTERVAL } from '../core/today.ts'
import { mixupsOf } from '../core/mixups.ts'
import type { Attempt, Deck, Item, NewOrder } from '../core/types.ts'
import { AnswersView } from './AnswersView.tsx'
import { EditScreen } from './EditScreen.tsx'
import type { ItemEditor } from './study.ts'
import { shortcuts } from '../settings.ts'
import { describe as describeKey, pressed } from '../shortcuts.ts'
import { Confirm } from './Confirm.tsx'
import { LESSON_SIZES } from './study.ts'
import { PromptView } from './PromptView.tsx'
import { formatAgo, formatDue, formatPercent, plural } from './format.ts'

interface Props {
  deck: Deck
  memory: Memory
  /** The attempt log, for the mix-ups view. */
  attempts: readonly Attempt[]
  today: number
  /** The set came with the app, so removing it leaves it ready to add again. */
  isExample: boolean
  /** The browser preview, where removing hides the set instead of moving its folder. */
  inBrowser: boolean
  /** Erase every attempt on the set. */
  onReset: () => Promise<void>
  /** Take the set out of the vault. */
  onRemove: () => Promise<void>
  /** What the set's own files ask a lesson to take. */
  defaultLessonSize: number
  /** Choose how many new items a lesson takes. Null goes back to the set's default. */
  onLessonSize: (size: number | null) => Promise<void>
  /** What the set's files say about the order of new items. */
  defaultNewOrder: NewOrder
  /** Choose the order new items come in. */
  onNewOrder: (order: NewOrder) => void
  /** Other answers this set no longer accepts, by item id. */
  turnedOff: Record<string, string[]>
  onTurnedOff: (turnedOff: Record<string, string[]>) => void
  /** Opens questions for editing. */
  editor?: ItemEditor
  onExit: () => void
}

const ORDER_NAME: Record<NewOrder, string> = { set: 'In set order', random: 'Random' }

/** One item's standing today. */
interface Cell {
  item: Item
  /** Chance of recalling it today, or null if it has not been learned. */
  recall: number | null
  /** Which of the five colour steps `recall` falls in. */
  step: number | null
  due: number | null
  interval: number | null
  mastered: boolean
}

/** The lower edge of each colour step. One hue, light to dark, so order is visible without the legend. */
const STEPS = [
  { from: 0, label: 'under 70%' },
  { from: 0.7, label: '70 to 80%' },
  { from: 0.8, label: '80 to 90%' },
  { from: 0.9, label: '90 to 95%' },
  { from: 0.95, label: '95% and up' },
]

function stepOf(recall: number): number {
  let step = 0
  STEPS.forEach((candidate, index) => {
    if (recall >= candidate.from) step = index
  })
  return step
}

/** Every item in a set, coloured by how likely it is to be recalled today. */
export function GridScreen(props: Props) {
  const { deck, memory, attempts, today, isExample, inBrowser, onReset, onRemove, onExit } = props
  const { defaultLessonSize, onLessonSize, turnedOff, onTurnedOff, editor, defaultNewOrder, onNewOrder } = props
  const [editing, setEditing] = useState<Item | null>(null)
  const editingRef = useRef(editing)
  editingRef.current = editing
  const [asking, setAsking] = useState<'reset' | 'remove' | null>(null)
  const tried = attempts.some((attempt) => attempt.deckId === deck.id)
  const [view, setView] = useState<'grid' | 'list' | 'mixups' | 'answers'>('grid')
  const mixups = useMemo(() => mixupsOf(attempts, deck), [attempts, deck, view])
  const [tip, setTip] = useState<{ cell: Cell; rect: DOMRect } | null>(null)
  const [active, setActive] = useState(0)
  const gridRef = useRef<HTMLDivElement>(null)

  const cells = useMemo<Cell[]>(
    () =>
      deck.items.map((item) => {
        const card = memory.get(deck.id, item.id)?.card ?? null
        if (!card) return { item, recall: null, step: null, due: null, interval: null, mastered: false }
        const recall = memory.retrievability(card, today)
        return {
          item,
          recall,
          step: stepOf(recall),
          due: card.due,
          interval: card.interval,
          mastered: card.interval > MASTERED_INTERVAL,
        }
      }),
    [deck, memory, today],
  )

  // Sets that group their items (times tables by table, flags by kind) get a block for each group.
  const groups = useMemo(() => {
    const blocks = new Map<number | undefined, { cell: Cell; index: number }[]>()
    cells.forEach((cell, index) => {
      const block = blocks.get(cell.item.group) ?? []
      block.push({ cell, index })
      blocks.set(cell.item.group, block)
    })
    return [...blocks.values()]
  }, [cells])

  const learned = cells.filter((cell) => cell.recall !== null).length
  const mastered = cells.filter((cell) => cell.mastered).length
  const due = cells.filter((cell) => cell.due !== null && cell.due <= today).length

  const tipRef = useRef(tip)
  tipRef.current = tip

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // While a question is open it has the keyboard, and so does the edit page.
      if (event.defaultPrevented || document.querySelector('dialog[open]') || editingRef.current) return
      if (editor && pressed(event, shortcuts().edit)) {
        // The question is the one with the focus (a cell, a row, an answer), or the cell under the pointer.
        const focused = document.activeElement instanceof HTMLElement ? document.activeElement.closest<HTMLElement>('[data-item-id]') : null
        const id = focused?.dataset.itemId ?? tipRef.current?.cell.item.id
        const item = deck.items.find((candidate) => candidate.id === id)
        if (item) {
          event.preventDefault()
          setTip(null)
          setEditing(item)
        }
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        onExit()
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault()
        setView((['grid', 'list', 'mixups', 'answers'] as const)[Number(event.key) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onExit, editor, deck])

  /** Arrow keys walk the grid, so 249 cells are one Tab stop and not 249. */
  const onGridKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const buttons = [...(gridRef.current?.querySelectorAll<HTMLButtonElement>('button.cell') ?? [])]
    const here = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (here < 0) return
    const rowOf = (button: HTMLButtonElement) => button.getBoundingClientRect().top
    const columnOf = (button: HTMLButtonElement) => button.getBoundingClientRect().left
    let target = -1
    if (event.key === 'ArrowRight') target = here + 1
    else if (event.key === 'ArrowLeft') target = here - 1
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const direction = event.key === 'ArrowDown' ? 1 : -1
      const row = rowOf(buttons[here])
      const column = columnOf(buttons[here])
      // The nearest cell in the next row over, by horizontal distance.
      let nextRow: number | null = null
      for (let i = here + direction; i >= 0 && i < buttons.length; i += direction) {
        const candidateRow = rowOf(buttons[i])
        if (candidateRow === row) continue
        if (nextRow === null) nextRow = candidateRow
        if (candidateRow !== nextRow) break
        if (target < 0 || Math.abs(columnOf(buttons[i]) - column) < Math.abs(columnOf(buttons[target]) - column)) target = i
      }
    } else return
    event.preventDefault()
    if (target >= 0 && target < buttons.length) {
      setActive(target)
      buttons[target].focus()
    }
  }

  if (editing && editor) {
    const state = editor.state(deck, editing)
    return (
      <EditScreen
        deck={deck}
        item={editing}
        original={state.original}
        edit={state.edit}
        turnedOff={state.turnedOff}
        onSave={(edit, off) => editor.save(deck, editing, edit, off)}
        onClose={() => setEditing(null)}
      />
    )
  }

  return (
    <main className="screen grid-screen" data-arrow-nav>
      <header className="play-head">
        <button type="button" className="btn" onClick={onExit}>
          <kbd>Esc</kbd> Home
        </button>
        <h1 className="play-title">{deck.name} · Mastery</h1>
        <div className="toggle" role="group" aria-label="View">
          <button type="button" className="btn" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
            Grid <kbd>1</kbd>
          </button>
          <button type="button" className="btn" aria-pressed={view === 'list'} onClick={() => setView('list')}>
            List <kbd>2</kbd>
          </button>
          <button type="button" className="btn" aria-pressed={view === 'mixups'} onClick={() => setView('mixups')}>
            Mix-ups{mixups.length > 0 && ` ${mixups.length}`} <kbd>3</kbd>
          </button>
          <button type="button" className="btn" aria-pressed={view === 'answers'} onClick={() => setView('answers')}>
            Answers <kbd>4</kbd>
          </button>
        </div>
      </header>

      <dl className="stats stats-large">
        <div>
          <dt>Learned</dt>
          <dd>
            {learned} of {cells.length}
          </dd>
        </div>
        <div>
          <dt>Mastered</dt>
          <dd>
            {mastered} of {cells.length}
          </dd>
        </div>
        <div>
          <dt>Due today</dt>
          <dd>{due}</dd>
        </div>
      </dl>
      <p className="note">
        {mastered === cells.length
          ? `This set is mastered: every item's interval has passed ${MASTERED_INTERVAL} days.`
          : `A set is mastered when every item's interval has passed ${MASTERED_INTERVAL} days.`}
      </p>

      <div className="legend" aria-label="Legend">
        <span className="legend-title">Chance of recall today</span>
        {STEPS.map((step, index) => (
          <span key={step.label} className="legend-key">
            <span className="cell-swatch" data-step={index} aria-hidden="true" />
            {step.label}
          </span>
        ))}
        <span className="legend-key">
          <span className="cell-swatch" data-step="new" aria-hidden="true" />
          not learned yet
        </span>
        <span className="legend-key">
          <span className="cell-swatch" data-step="4" data-mastered="true" aria-hidden="true" />
          interval over {MASTERED_INTERVAL} days
        </span>
      </div>

      {view === 'answers' ? (
        <AnswersView deck={deck} turnedOff={turnedOff} onChange={onTurnedOff} />
      ) : view === 'mixups' ? (
        mixups.length === 0 ? (
          <p className="note">No mix-ups yet. A pair appears here when you type one item's answer for another.</p>
        ) : (
          <div className="scroll">
            <table className="mixups">
              <thead>
                <tr>
                  <th scope="col">Pair</th>
                  <th scope="col">Times</th>
                  <th scope="col">Which way</th>
                  <th scope="col">Last</th>
                </tr>
              </thead>
              <tbody>
                {mixups.map((pair) => (
                  <tr key={`${pair.a.id}/${pair.b.id}`}>
                    <th scope="row">
                      <span className="mixup-pair">
                        <span className="mixup-side">
                          <PromptView deck={deck} item={pair.a} slot="inline" />
                          <span className="num">{pair.a.answers[0]}</span>
                        </span>
                        <span className="mixup-side">
                          <PromptView deck={deck} item={pair.b} slot="inline" />
                          <span className="num">{pair.b.answers[0]}</span>
                        </span>
                      </span>
                    </th>
                    <td className="num">{pair.total}</td>
                    <td>
                      {pair.aAsB > 0 && (
                        <span className="mixup-way">
                          {pair.a.answers[0]} answered as {pair.b.answers[0]}: {pair.aAsB}
                        </span>
                      )}
                      {pair.bAsA > 0 && (
                        <span className="mixup-way">
                          {pair.b.answers[0]} answered as {pair.a.answers[0]}: {pair.bAsA}
                        </span>
                      )}
                    </td>
                    <td>{formatAgo(pair.lastDay, today)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : view === 'grid' ? (
        <div className="cells" ref={gridRef} onKeyDown={onGridKey} role="group" aria-label={`${deck.name}, every item`}>
          {groups.map((block, blockIndex) => (
            <div key={blockIndex} className="cell-block" data-kind={kindOf(deck, block[0].cell.item) ?? undefined}>
              {/* In a set of records each block is one kind of card, and says which. */}
              {kindOf(deck, block[0].cell.item) && <p className="cell-kind eyebrow">{kindOf(deck, block[0].cell.item)}</p>}
              {block.map(({ cell, index }) => (
                <button
                  key={cell.item.id}
                  type="button"
                  className="cell"
                  data-step={cell.step ?? 'new'}
                  data-mastered={cell.mastered}
                  tabIndex={index === active ? 0 : -1}
                  data-item-id={cell.item.id}
                  aria-label={describe(cell, today)}
                  onFocus={(event) => {
                    setActive(index)
                    setTip({ cell, rect: event.currentTarget.getBoundingClientRect() })
                  }}
                  onBlur={() => setTip(null)}
                  onMouseEnter={(event) => setTip({ cell, rect: event.currentTarget.getBoundingClientRect() })}
                  onMouseLeave={() => setTip(null)}
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col">Answer</th>
                <th scope="col">Recall today</th>
                <th scope="col">Next review</th>
                <th scope="col">Interval</th>
                {editor && (
                  <th scope="col">
                    <span className="visually-hidden">Edit</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {cells.map((cell) => (
                <tr key={cell.item.id} data-item-id={cell.item.id}>
                  <th scope="row">
                    <PromptView deck={deck} item={cell.item} slot="inline" />
                    {cell.item.ask && <span className="check-also">{cell.item.ask}</span>}
                  </th>
                  <td className="num">{cell.item.answers[0]}</td>
                  <td className="num">{cell.recall === null ? 'not learned yet' : formatPercent(cell.recall)}</td>
                  <td>{formatDue(cell.due, today)}</td>
                  <td className="num">
                    {cell.interval === null ? '–' : plural(cell.interval, 'day')}
                    {cell.mastered && ' · mastered'}
                  </td>
                  {editor && (
                    <td>
                      <button type="button" className="btn btn-quiet" onClick={() => setEditing(cell.item)}>
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="set-manage" aria-labelledby="set-manage-title">
        <h2 id="set-manage-title">This set</h2>
        {editor && (
          <p className="note">
            To change a question, give it the focus in the grid, the list or Answers, or point at its cell, and press{' '}
            <kbd>{describeKey(shortcuts().edit)}</kbd>.
          </p>
        )}
        <div className="set-option">
          <div className="setting-text">
            <span id="lesson-size-label">New items per lesson</span>
            <p>
              How many new items Learn takes at a time.{' '}
              {deck.lessonSize === defaultLessonSize ? "This is the set's default." : `The set's default is ${defaultLessonSize}.`}
            </p>
          </div>
          <div className="stepper" role="group" aria-labelledby="lesson-size-label">
            <button
              type="button"
              className="btn btn-square"
              data-repeat
              aria-label="Fewer"
              disabled={deck.lessonSize <= LESSON_SIZES.min}
              onClick={() => void onLessonSize(deck.lessonSize - 1)}
            >
              −
            </button>
            <output className="stepper-value" aria-live="polite">
              {deck.lessonSize}
            </output>
            <button
              type="button"
              className="btn btn-square"
              data-repeat
              aria-label="More"
              disabled={deck.lessonSize >= Math.min(LESSON_SIZES.max, deck.items.length)}
              onClick={() => void onLessonSize(deck.lessonSize + 1)}
            >
              +
            </button>
            {deck.lessonSize !== defaultLessonSize && (
              <button type="button" className="btn btn-quiet" onClick={() => void onLessonSize(null)}>
                Use default
              </button>
            )}
          </div>
        </div>
        <div className="set-option">
          <div className="setting-text">
            <span id="new-order-label">Order of new items</span>
            <p>
              Which new items Learn takes next: the next ones in the set, or any, at random.{' '}
              {deck.newOrder === defaultNewOrder ? "This is the set's default." : `The set's default is ${ORDER_NAME[defaultNewOrder].toLowerCase()}.`}
            </p>
          </div>
          <div className="toggle" role="group" aria-labelledby="new-order-label">
            {(['set', 'random'] as const).map((order) => (
              <button key={order} type="button" className="btn" aria-pressed={deck.newOrder === order} onClick={() => onNewOrder(order)}>
                {ORDER_NAME[order]}
              </button>
            ))}
          </div>
        </div>
        <div className="set-manage-actions">
          <button type="button" className="btn" disabled={!tried} onClick={() => setAsking('reset')}>
            Reset progress
          </button>
          <button type="button" className="btn" onClick={() => setAsking('remove')}>
            Remove set
          </button>
        </div>
      </section>

      {asking === 'reset' && (
        <Confirm
          title={`Reset progress on ${deck.name}?`}
          action="Reset progress"
          busyLabel="Resetting…"
          onConfirm={async () => {
            await onReset()
            setAsking(null)
          }}
          onCancel={() => setAsking(null)}
        >
          <p>
            Every attempt on this set is erased, and with it the review dates, speedrun times and mix-ups. All{' '}
            {plural(cells.length, 'item')} become new again. This cannot be undone.
          </p>
        </Confirm>
      )}
      {asking === 'remove' && (
        <Confirm
          title={`Remove ${deck.name}?`}
          action="Remove set"
          busyLabel="Removing…"
          onConfirm={onRemove}
          onCancel={() => setAsking(null)}
        >
          <p>
            {inBrowser
              ? 'The set is taken out of this preview.'
              : "The set's folder goes to the Recycle Bin, from where it can be put back."}{' '}
            {isExample && 'It came with the app, so it can be added again from the home screen at any time. '}
            Your progress on it is kept, and comes back if the set does. To erase that too, reset progress first.
          </p>
        </Confirm>
      )}

      {tip && view === 'grid' && <Tip deck={deck} cell={tip.cell} rect={tip.rect} today={today} />}
    </main>
  )
}

/** What an item's kind of card is called, in a set of records. */
function kindOf(deck: Deck, item: Item): string | null {
  return deck.cards?.find((card) => card.id === item.card)?.name ?? null
}

function describe(cell: Cell, today: number): string {
  const name = cell.item.answers[0]
  if (cell.recall === null) return `${name}: not learned yet`
  return `${name}: ${formatPercent(cell.recall)} chance of recall today, next review ${formatDue(cell.due, today)}`
}

/** The details of the cell under the pointer or the keyboard focus. */
function Tip({ deck, cell, rect, today }: { deck: Deck; cell: Cell; rect: DOMRect; today: number }) {
  const HALF_WIDTH = 120
  const centre = Math.min(Math.max(rect.left + rect.width / 2, HALF_WIDTH + 8), window.innerWidth - HALF_WIDTH - 8)
  const below = rect.top < 170
  return (
    <div
      className="tip"
      data-below={below}
      style={{ left: centre, top: below ? rect.bottom + 8 : rect.top - 8 }}
      role="tooltip"
    >
      <PromptView deck={deck} item={cell.item} slot="inline" className="tip-prompt" />
      {cell.item.ask && <p className="tip-line">{cell.item.ask}</p>}
      <p className="tip-name">{cell.item.answers[0]}</p>
      {cell.recall === null ? (
        <p className="tip-line">Not learned yet</p>
      ) : (
        <dl className="tip-facts">
          <dt>Recall today</dt>
          <dd>{formatPercent(cell.recall)}</dd>
          <dt>Next review</dt>
          <dd>{formatDue(cell.due, today)}</dd>
          <dt>Interval</dt>
          <dd>{plural(cell.interval ?? 0, 'day')}</dd>
        </dl>
      )}
    </div>
  )
}
