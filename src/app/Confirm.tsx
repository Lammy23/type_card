import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BusyButton } from './BusyButton.tsx'

/**
 * Give the focus back once a dialog has gone: to what had it before, or,
 * where that has gone too (a line of the sidebar renamed or moved), to the
 * open line of the sidebar. Never while another dialog has taken its place.
 */
export function returnFocus(before: Element | null): void {
  if (document.querySelector('dialog[open]')) return
  const target = before instanceof HTMLElement && before.isConnected && before !== document.body ? before : document.querySelector<HTMLElement>('.side nav [aria-current="page"]')
  target?.focus()
}

interface Props {
  title: string
  children: ReactNode
  /** The words on the button that does it, such as "Reset progress". */
  action: string
  busyLabel: string
  onConfirm: () => Promise<void>
  onCancel: () => void
}

/**
 * Asks before something that cannot be taken back. Cancel has the focus, so
 * Enter pressed out of habit does nothing harmful. Escape cancels.
 */
export function Confirm({ title, children, action, busyLabel, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = ref.current
    const before = document.activeElement
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      dialog?.close()
      returnFocus(before)
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="confirm-title"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      onKeyDown={(event) => {
        // The screen behind has its own keys. None of them should reach it while this is open.
        if (event.key === 'Escape') onCancel()
        event.stopPropagation()
        if (event.key === 'Escape') event.preventDefault()
      }}
    >
      <h2 id="confirm-title">{title}</h2>
      <div className="confirm-body">{children}</div>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <div className="confirm-actions">
        <button type="button" className="btn" autoFocus onClick={onCancel}>
          Cancel
        </button>
        <BusyButton
          className="btn btn-danger"
          busyLabel={busyLabel}
          onClick={async () => {
            setError(null)
            try {
              await onConfirm()
            } catch (failure) {
              setError(failure instanceof Error ? failure.message : String(failure))
            }
          }}
        >
          {action}
        </BusyButton>
      </div>
    </dialog>
  )
}

/** Says that something went wrong, and what. OK, Enter or Escape closes it. */
export function Alert({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    const before = document.activeElement
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      dialog?.close()
      returnFocus(before)
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className="confirm"
      role="alertdialog"
      aria-labelledby="alert-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }}
    >
      <h2 id="alert-title">{title}</h2>
      <div className="confirm-body">{children}</div>
      <div className="confirm-actions">
        <button type="button" className="btn" autoFocus onClick={onClose}>
          OK
        </button>
      </div>
    </dialog>
  )
}

/**
 * Asks for a name, with the one there now in the field, chosen, so typing
 * replaces it. Enter saves it, Escape leaves it as it was. `problem` says
 * what is wrong with a name, or null.
 */
export function NameDialog({
  title,
  value: initial,
  problem,
  action,
  busyAction,
  onSubmit,
  onCancel,
}: {
  title: string
  value: string
  problem: (name: string) => string | null
  action: string
  busyAction: string
  onSubmit: (name: string) => Promise<void> | void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    const before = document.activeElement
    if (dialog && !dialog.open) dialog.showModal()
    inputRef.current?.select()
    return () => {
      dialog?.close()
      returnFocus(before)
    }
  }, [])

  const submit = async () => {
    const wrong = problem(value)
    if (wrong) {
      setError(wrong)
      return
    }
    if (value.trim() === initial) {
      onCancel()
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSubmit(value.trim())
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="name-title"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      onKeyDown={(event) => {
        // The screen behind has its own keys. None of them should reach it while this is open.
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          onCancel()
        }
      }}
    >
      <h2 id="name-title">{title}</h2>
      <form
        className="confirm-body"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <label className="field name-field">
          <span>Name</span>
          <input
            ref={inputRef}
            value={value}
            maxLength={120}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              setValue(event.target.value)
              setError(null)
            }}
          />
        </label>
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? busyAction : action}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/**
 * Puts a set in a folder of the sidebar: one there already, a new one by its
 * name, or none. The field takes a new name and Enter makes the folder; Up
 * and Down walk the folders there are, and Enter on one moves the set there.
 */
export function MoveToGroup({
  name,
  current,
  groups,
  problem,
  onMove,
  onCancel,
}: {
  name: string
  /** The folder the set is in now, if any. */
  current: string | null
  groups: readonly string[]
  problem: (group: string) => string | null
  onMove: (group: string | null) => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const choices = [...groups.filter((group) => group !== current), ...(current ? [null] : [])]

  useEffect(() => {
    const dialog = ref.current
    const before = document.activeElement
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      dialog?.close()
      returnFocus(before)
    }
  }, [])

  /** The field and the choices, in the order Up and Down walk them. */
  const lines = () => [...(ref.current?.querySelectorAll<HTMLElement>('input, .move-choice') ?? [])]

  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="move-title"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          onCancel()
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const all = lines()
          const at = all.findIndex((line) => line === document.activeElement)
          all[Math.max(0, Math.min(all.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus()
        }
      }}
    >
      <h2 id="move-title">Move {name} to a folder</h2>
      <form
        className="confirm-body"
        onSubmit={(event) => {
          event.preventDefault()
          const wrong = problem(value)
          if (wrong) setError(wrong)
          else onMove(value.trim())
        }}
      >
        <label className="field name-field">
          <span>New folder</span>
          <input
            value={value}
            autoFocus
            maxLength={120}
            spellCheck={false}
            autoComplete="off"
            placeholder="Chemistry"
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              setValue(event.target.value)
              setError(null)
            }}
          />
        </label>
        {error && (
          <p className="problem" role="alert">
            {error}
          </p>
        )}
        {choices.length > 0 && (
          <ul className="move-choices" aria-label="Folders">
            {choices.map((group) => (
              <li key={group ?? ''}>
                <button type="button" className="move-choice" onClick={() => onMove(group)}>
                  {group ?? 'No folder'}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="confirm-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Make folder
          </button>
        </div>
      </form>
    </dialog>
  )
}
