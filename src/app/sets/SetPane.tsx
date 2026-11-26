import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { ItemFields } from '../../core/sets/edit.ts'
import type { Memory } from '../../core/study/memory.ts'
import { mixupsOf } from '../../core/study/mixups.ts'
import type { Checking } from '../../core/study/review.ts'
import type { SetSource } from '../../core/sets/set-edit.ts'
import { runsOf } from '../../core/study/runs.ts'
import { savedProgress, type SavedSession } from '../../core/study/session.ts'
import { MASTERED_INTERVAL, lessonLength, type DeckStatus } from '../../core/study/today.ts'
import type { Attempt, Deck, Item, NewOrder } from '../../core/sets/types.ts'
import { shortcuts } from '../../settings.ts'
import { pressed } from '../../shortcuts.ts'
import { AnswersView } from '../study/AnswersView.tsx'
import { CheckScreen } from '../CheckScreen.tsx'
import { Confirm } from '../../lammy-kit/Confirm.tsx'
import { EditScreen } from './EditScreen.tsx'
import { formatAgo, formatClock, formatDue, formatPercent, plural } from './format.ts'
import { ItemsEditor } from './ItemsEditor.tsx'
import { PromptView } from '../study/PromptView.tsx'
import { Stepper } from '../../lammy-kit/Stepper.tsx'
import { LESSON_SIZES, type ItemEditor } from '../study/study.ts'
import { Tabs, TabsList, TabsTrigger } from '../../lammy-kit/ui/tabs.tsx'
import { Button } from '../../lammy-kit/ui/button.tsx'

/** The parts of a set's pane. Check is there only while something waits to be looked over. */
export type SetTab = 'overview' | 'mastery' | 'mixups' | 'items' | 'answers' | 'check'
const TAB_NAME: Record<SetTab, string> = { overview: 'Overview', mastery: 'Mastery', mixups: 'Mix-ups', items: 'Items', answers: 'Answers', check: 'Check' }

interface Props {
  deck: Deck
  memory: Memory
  /** The attempt log, for mix-ups and speedrun times. */
  attempts: readonly Attempt[]
  today: number
  /** Where the set stands today: what is due, new and untested. */
  status: DeckStatus
  /** What waits to be looked over before it is taught, if anything does. */
  checking: Checking | undefined
  /** The set's unfinished lesson, if it has one. */
  paused: SavedSession | undefined
  /** Each item as the set's own files give it. */
  original: (item: Item) => ItemFields
  tab: SetTab
  onTab: (tab: SetTab) => void
  /** Which question is being asked before something that cannot be taken back. */
  asking: 'reset' | 'remove' | null
  onAsk: (asking: 'reset' | 'remove' | null) => void
  /** The set came with the app, so removing it leaves it ready to add again. */
  isExample: boolean
  /** The browser preview, where removing hides the set instead of moving its folder. */
  inBrowser: boolean
  onReset: () => Promise<void>
  onRemove: () => Promise<void>
  /** What the set's own files ask a lesson to take. */
  defaultLessonSize: number
  /** Choose how many new items a lesson takes. Null goes back to the set's default. */
  onLessonSize: (size: number | null) => void
  defaultNewOrder: NewOrder
  onNewOrder: (order: NewOrder) => void
  /** Other answers this set no longer accepts, by item id. */
  turnedOff: Record<string, string[]>
  onTurnedOff: (turnedOff: Record<string, string[]>) => void
  editor?: ItemEditor
  /** The set's files as they were read, for the Items tab. Absent where sets are not files. */
  source: SetSource | undefined
  /** Why the set's items cannot be changed here, or null when they can. */
  locked: string | null
  onSaveItems: (after: SetSource, deck: Deck) => Promise<void>
  onPickPicture: (() => Promise<string | null>) | null
  onReview: () => void
  onLearn: () => void
  onPretest: () => void
  onSpeedrun: () => void
  onApprove: () => void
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
  { from: 0.7, label: '70 to 80' },
  { from: 0.8, label: '80 to 90' },
  { from: 0.9, label: '90 to 95' },
  { from: 0.95, label: '95 and up' },
]

function stepOf(recall: number): number {
  let step = 0
  STEPS.forEach((candidate, index) => {
    if (recall >= candidate.from) step = index
  })
  return step
}

/** One set: what to do next with it, how well it is known, and how it is set up. */
export function SetPane(props: Props) {
  const { deck, memory, attempts, today, status, checking, paused, original, tab, onTab, asking, onAsk } = props
  const { isExample, inBrowser, onReset, onRemove, defaultLessonSize, onLessonSize, defaultNewOrder, onNewOrder } = props
  const { turnedOff, onTurnedOff, editor, onReview, onLearn, onPretest, onSpeedrun, onApprove } = props
  const { source, locked, onSaveItems, onPickPicture } = props
  const [editing, setEditing] = useState<Item | null>(null)
  const editingRef = useRef(editing)
  editingRef.current = editing
  const tried = attempts.some((attempt) => attempt.deckId === deck.id)
  const mixups = useMemo(() => mixupsOf(attempts, deck), [attempts, deck, tab])
  const runs = useMemo(() => runsOf(attempts, deck).filter((run) => run.complete).sort((a, b) => a.timeMs - b.timeMs), [attempts, deck, tab])
  const [tip, setTip] = useState<{ cell: Cell; rect: DOMRect } | null>(null)
  const [active, setActive] = useState(0)
  const gridRef = useRef<HTMLDivElement>(null)
  const tabs: SetTab[] = ['overview', 'mastery', 'mixups', 'items', 'answers', ...(checking ? (['check'] as const) : [])]
  // A tab that is no longer there, such as Check once the set is approved, falls back to the first.
  const shown: SetTab = tabs.includes(tab) ? tab : 'overview'

  const cells = useMemo<Cell[]>(
    () =>
      deck.items.map((item) => {
        const card = memory.get(deck.id, item.id)?.card ?? null
        if (!card) return { item, recall: null, step: null, due: null, interval: null, mastered: false }
        const recall = memory.retrievability(card, today)
        return { item, recall, step: stepOf(recall), due: card.due, interval: card.interval, mastered: card.interval > MASTERED_INTERVAL }
      }),
    [deck, memory, today],
  )

  // Sets that group their items (times tables by table, flags by kind, records by kind of card) get a block for each group.
  const groups = useMemo(() => {
    const blocks = new Map<number | undefined, { cell: Cell; index: number }[]>()
    cells.forEach((cell, index) => {
      const block = blocks.get(cell.item.group) ?? []
      block.push({ cell, index })
      blocks.set(cell.item.group, block)
    })
    return [...blocks.values()]
  }, [cells])

  const tipRef = useRef(tip)
  tipRef.current = tip

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // While a question is open it has the keyboard, and so does the edit page.
      if (event.defaultPrevented || document.querySelector('[data-modal-content]') || editingRef.current) return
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
      if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return
      const index = event.key.length === 1 ? Number(event.key) - 1 : -1
      if (Number.isInteger(index) && index >= 0 && index < tabs.length) {
        event.preventDefault()
        onTab(tabs[index])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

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

  const due = status.due.length
  const lesson = lessonLength(deck, status.fresh)
  const resume = paused ? savedProgress(paused) : null
  const best = runs[0]
  const facts = [
    deck.records ? `${plural(deck.items.length, 'item')} from ${plural(deck.records.length, 'record')}` : plural(deck.items.length, 'item'),
    `${status.learned} learned`,
    `${status.mastered} mastered`,
    due > 0 ? `${due} due` : null,
    best ? `best run ${formatClock(best.timeMs)}` : null,
  ].filter(Boolean)

  // The filled button is the next thing to do with the set. Nothing new is taught while something waits to be checked.
  const next = checking ? 'check' : due > 0 ? 'review' : resume || lesson > 0 ? 'learn' : 'speedrun'
  const learnLabel = resume ? 'Resume lesson' : `Learn ${lesson} new`
  const button = (kind: string, label: string, run: () => void) => (
    <Button key={kind} variant={next === kind ? 'primary' : kind === 'pretest' || kind === 'speedrun' ? 'quiet' : 'default'} onClick={run}>
      {label}
    </Button>
  )

  return (
    <main className="screen set-pane" data-arrow-nav="focus">
      <header className="pane-head">
        <div>
          <h1>{deck.name}</h1>
          <p className="pane-meta">
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </p>
        </div>
        <div className="pane-actions">
          {/* On the Check tab the button to press is Approve, in the table's own head. */}
          {checking && shown !== 'check' && button('check', `Check ${plural(checking.waiting.size, 'item')}`, () => onTab('check'))}
          {due > 0 && button('review', `Review ${due}`, onReview)}
          {!checking && (resume || lesson > 0) && button('learn', learnLabel, onLearn)}
          {!checking && status.untested.length > 0 && button('pretest', 'Pre-test', onPretest)}
          {!checking && button('speedrun', 'Speedrun', onSpeedrun)}
        </div>
      </header>

      <Tabs className="tabs-root" value={shown} activationMode="manual" onValueChange={(name) => onTab(name as typeof shown)}>
        <TabsList>
          {tabs.map((name) => (
            <TabsTrigger key={name} value={name}>
              {TAB_NAME[name]}
              {name === 'mixups' && mixups.length > 0 && ` ${mixups.length}`}
              {name === 'check' && checking && ` ${checking.waiting.size}`}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="pane-body" role="tabpanel">
        {shown === 'check' && checking ? (
          <CheckScreen deck={deck} checking={checking} original={original} onApprove={onApprove} />
        ) : shown === 'items' ? (
          <ItemsEditor deck={deck} source={source} locked={locked} onSave={onSaveItems} onPickPicture={onPickPicture} />
        ) : shown === 'answers' ? (
          <AnswersView deck={deck} turnedOff={turnedOff} onChange={onTurnedOff} />
        ) : shown === 'mixups' ? (
          mixups.length === 0 ? (
            <p className="note">No mix-ups yet</p>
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
                            <span>{pair.a.answers[0]}</span>
                          </span>
                          <span className="mixup-side">
                            <PromptView deck={deck} item={pair.b} slot="inline" />
                            <span>{pair.b.answers[0]}</span>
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
        ) : shown === 'mastery' ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Shown</th>
                  <th scope="col">Typed</th>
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
                    <td>{cell.item.answers[0]}</td>
                    <td className="num">{cell.recall === null ? <span className="note">not learned</span> : formatPercent(cell.recall)}</td>
                    <td>{formatDue(cell.due, today)}</td>
                    <td className="num">
                      {cell.interval === null ? '–' : plural(cell.interval, 'day')}
                      {cell.mastered && ' · mastered'}
                    </td>
                    {editor && (
                      <td>
                        <Button variant="quiet" onClick={() => setEditing(cell.item)}>
                          Edit
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <section className="group">
              <h2 className="eyebrow">{deck.cards ? 'Each kind of card' : 'Every item'}</h2>
              <div className="cells" ref={gridRef} onKeyDown={onGridKey} role="group" aria-label={`${deck.name}, every item`}>
                {groups.map((block, blockIndex) => {
                  const kind = kindOf(deck, block[0].cell.item)
                  return (
                    <div key={blockIndex} className="cell-block" data-kind={kind ?? undefined}>
                      {/* In a set of records each block is one kind of card, and says which. */}
                      {kind && <p className="cell-kind">{kind}</p>}
                      <div className="cell-row">
                        {block.map(({ cell, index }) => (
                          <Button variant="chrome"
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
                    </div>
                  )
                })}
              </div>
              <div className="legend" aria-label="Legend">
                <span>Chance of recall today</span>
                {STEPS.map((step, index) => (
                  <span key={step.label} className="legend-key">
                    <span className="cell-swatch" data-step={index} aria-hidden="true" />
                    {step.label}
                  </span>
                ))}
                <span className="legend-key">
                  <span className="cell-swatch" data-step="new" aria-hidden="true" />
                  not learned
                </span>
                <span className="legend-key">
                  <span className="cell-swatch" data-step="4" data-mastered="true" aria-hidden="true" />
                  mastered, over {MASTERED_INTERVAL} days
                </span>
              </div>
            </section>

            <div className="cols">
              <section className="group">
                <h2 className="eyebrow">Most mixed up</h2>
                {mixups.length === 0 ? (
                  <p className="note">None yet</p>
                ) : (
                  <ul className="rows">
                    {mixups.slice(0, 3).map((pair) => (
                      <li key={`${pair.a.id}/${pair.b.id}`}>
                        <span className="row-name">
                          <b>{pair.a.answers[0]}</b> <span className="note">and</span> <b>{pair.b.answers[0]}</b>
                        </span>
                        <span className="row-how">{plural(pair.total, 'time')}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="group">
                <h2 className="eyebrow">Speedruns</h2>
                {runs.length === 0 ? (
                  <p className="note">Not run yet</p>
                ) : (
                  <ul className="rows">
                    {runs.slice(0, 3).map((run) => (
                      <li key={run.startedAt}>
                        <span className="row-name">{formatClock(run.timeMs)}</span>
                        <span className="row-how">
                          {plural(run.misses, 'miss', 'misses')} · {formatAgo(run.day, today)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <section className="group" aria-labelledby="set-manage-title">
              <h2 className="eyebrow" id="set-manage-title">
                This set
              </h2>
              <ul className="rows">
                {deck.description && (
                  <li>
                    <span className="row-name row-wrap">{deck.description}</span>
                  </li>
                )}
                <li>
                  <span className="row-name" id="lesson-size-label">
                    New items in a lesson
                  </span>
                  {deck.lessonSize !== defaultLessonSize && (
                    <Button variant="quiet" onClick={() => onLessonSize(null)}>
                      Use {defaultLessonSize}, the set's own
                    </Button>
                  )}
                  <Stepper
                    value={deck.lessonSize}
                    min={LESSON_SIZES.min}
                    max={Math.min(LESSON_SIZES.max, deck.items.length)}
                    labelledBy="lesson-size-label"
                    onChange={onLessonSize}
                  />
                </li>
                <li>
                  <span className="row-name" id="new-order-label">
                    Order of new items
                  </span>
                  {deck.newOrder !== defaultNewOrder && <span className="row-how">the set's own is {ORDER_NAME[defaultNewOrder].toLowerCase()}</span>}
                  <div className="toggle" role="group" aria-labelledby="new-order-label">
                    {(['set', 'random'] as const).map((order) => (
                      <Button key={order}  aria-pressed={deck.newOrder === order} onClick={() => onNewOrder(order)}>
                        {ORDER_NAME[order]}
                      </Button>
                    ))}
                  </div>
                </li>
                <li>
                  <span className="row-name">Progress and files</span>
                  <Button variant="quiet" disabled={!tried} onClick={() => onAsk('reset')}>
                    Reset progress
                  </Button>
                  <Button variant="quiet" onClick={() => onAsk('remove')}>
                    Delete set
                  </Button>
                </li>
              </ul>
            </section>
          </>
        )}
      </div>

      {asking === 'reset' && (
        <Confirm
          title={`Reset progress on ${deck.name}?`}
          action="Reset progress"
          busyLabel="Resetting…"
          onConfirm={async () => {
            await onReset()
            onAsk(null)
          }}
          onCancel={() => onAsk(null)}
        >
          <p>
            Every attempt on this set is erased, and with it the review dates, speedrun times and mix-ups. All {plural(cells.length, 'item')} become new
            again. This cannot be undone.
          </p>
        </Confirm>
      )}
      {asking === 'remove' && (
        <Confirm title={`Delete ${deck.name}?`} action="Delete set" busyLabel="Deleting…" onConfirm={onRemove} onCancel={() => onAsk(null)}>
          <p>
            {inBrowser ? 'The set is taken out of this preview.' : "The set's folder goes to the Recycle Bin, from where it can be put back."}{' '}
            {isExample && 'It came with the app, so it can be added again at any time. '}
            Your progress on it is kept, and comes back if the set does. To erase that too, reset progress first.
          </p>
        </Confirm>
      )}

      {tip && shown === 'overview' && <Tip deck={deck} cell={tip.cell} rect={tip.rect} today={today} />}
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
    <div className="tip" data-below={below} style={{ left: centre, top: below ? rect.bottom + 8 : rect.top - 8 }} role="tooltip">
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
