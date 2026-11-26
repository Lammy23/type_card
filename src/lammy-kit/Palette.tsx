// From the Lammy 10K kit. Change it there, not here.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { carryDialogFocus, Dialog } from './ui/dialog.tsx'
import { Input } from './ui/input.tsx'

/** One thing the palette can do. */
export interface Command {
  /** Tells two lines apart. Left out, the label does. */
  id?: string
  /** What it is called. Words before a colon say what is done, and the rest to what: "Open: Settings". */
  label: string
  /** The key that does the same from the window, if there is one. */
  keys?: string
  run: () => void
}

/** The commands whose names hold every word typed, in the order they were given. */
export function matching<T extends Command>(commands: readonly T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return commands.filter((command) => {
    const label = command.label.toLowerCase()
    return words.every((word) => label.includes(word))
  })
}

/** A label with the words before its colon set apart. */
function verbAndName(command: Command): ReactNode {
  const split = command.label.indexOf(': ')
  if (split <= 0) return command.label
  return (
    <>
      <span className="palette-verb">{command.label.slice(0, split + 1)} </span>
      {command.label.slice(split + 2)}
    </>
  )
}

interface Props<T extends Command> {
  commands: readonly T[]
  onClose: () => void
  /** What the panel is called to a screen reader. */
  label: string
  /** What the field is called to a screen reader. */
  fieldLabel: string
  placeholder: string
  /** What the list says when nothing is found. */
  emptyText?: string
  /** Which commands a query finds, and in what order. Keep it the same function between renders. */
  find?: (commands: readonly T[], query: string) => readonly T[]
  /** How a line's name is drawn. */
  renderName?: (command: T) => ReactNode
  /** A short note beside the name, such as what sort of thing it is. */
  renderNote?: (command: T) => ReactNode
}

/**
 * Every action in the program, found by typing a few letters of it. It is what
 * lets the screens carry so few buttons.
 */
export function Palette<T extends Command>({ commands, onClose, label, fieldLabel, placeholder, emptyText = 'Nothing by that name', find = matching, renderName = verbAndName, renderNote }: Props<T>) {
  const before = useRef(document.activeElement)
  const listRef = useRef<HTMLOListElement>(null)
  const listId = useId()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState(0)
  const found = useMemo(() => find(commands, query), [find, commands, query])
  const at = Math.min(picked, Math.max(0, found.length - 1))

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [at, found])

  const run = (command: T | undefined) => {
    if (!command) return
    carryDialogFocus(before.current)
    onClose()
    command.run()
  }

  return (
    <Dialog
      initialFocus=".palette-input"
      onDismiss={onClose}
      className="palette"
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const step = event.key === 'ArrowDown' ? 1 : found.length - 1
          setPicked(found.length === 0 ? 0 : (at + step) % found.length)
        } else if (event.key === 'Enter') {
          event.preventDefault()
          run(found[at])
        }
        // The window behind has its own keys. None of them should reach it while this is open.
        // Escape is the Dialog's to answer (onDismiss).
        event.stopPropagation()
      }}
    >
      <Input
        className="palette-input"
        type="text"
        name="command"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        aria-label={fieldLabel}
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={found.length > 0 ? `${listId}-${at}` : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setPicked(0)
        }}
      />
      <ol className="palette-list" id={listId} role="listbox" ref={listRef}>
        {found.map((command, index) => (
          <li key={command.id ?? command.label} id={`${listId}-${index}`} role="option" aria-selected={index === at} onMouseMove={() => setPicked(index)} onClick={() => run(command)}>
            <span className="palette-name">{renderName(command)}</span>
            {renderNote && <span className="palette-kind">{renderNote(command)}</span>}
            {command.keys && <span className="keyhint">{command.keys}</span>}
          </li>
        ))}
        {found.length === 0 && <li className="palette-none">{emptyText}</li>}
      </ol>
    </Dialog>
  )
}
