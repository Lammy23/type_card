import { Input } from '../../kit/ui/input.tsx'
import { useEffect, useMemo, useRef, useState } from 'react'

/** One thing the palette can do. */
export interface Command {
  /** What it is called. Words before a colon say what is done, and the rest to what: "Learn: Flags of the world". */
  label: string
  /** The key that does the same from the frame, if there is one. */
  keys?: string
  run: () => void
}

/** The commands whose names hold every word typed, in the order they were given. */
export function matching(commands: readonly Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return commands.filter((command) => {
    const label = command.label.toLowerCase()
    return words.every((word) => label.includes(word))
  })
}

/**
 * Every action in the app, found by typing a few letters of it. It is what
 * lets the screens carry so few buttons.
 */
export function Palette({ commands, onClose }: { commands: readonly Command[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState(0)
  const found = useMemo(() => matching(commands, query), [commands, query])
  const at = Math.min(picked, Math.max(0, found.length - 1))

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [at, found])

  const run = (command: Command | undefined) => {
    if (!command) return
    onClose()
    command.run()
  }

  return (
    <dialog
      ref={ref}
      className="palette"
      aria-label="Go to or run"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        // A click on the dimmed window around the palette closes it.
        if (event.target === ref.current) onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const step = event.key === 'ArrowDown' ? 1 : found.length - 1
          setPicked(found.length === 0 ? 0 : (at + step) % found.length)
        } else if (event.key === 'Enter') {
          event.preventDefault()
          run(found[at])
        } else if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
        // The frame behind has its own keys. None of them should reach it while this is open.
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
        placeholder="Type a set or an action…"
        aria-label="Set or action"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setPicked(0)
        }}
      />
      <ol className="palette-list" role="listbox" ref={listRef}>
        {found.map((command, index) => {
          const split = command.label.indexOf(': ')
          return (
            <li key={command.label} role="option" aria-selected={index === at} onMouseMove={() => setPicked(index)} onClick={() => run(command)}>
              <span className="palette-name">
                {split > 0 && <span className="palette-verb">{command.label.slice(0, split + 1)} </span>}
                {split > 0 ? command.label.slice(split + 2) : command.label}
              </span>
              {command.keys && <span className="keyhint">{command.keys}</span>}
            </li>
          )
        })}
        {found.length === 0 && <li className="palette-none">Nothing by that name</li>}
      </ol>
    </dialog>
  )
}
