import { Dialog } from '../../kit/ui/dialog.tsx'
import { Input } from '../../kit/ui/input.tsx'
import { useRef, useState, type ReactNode } from 'react'
import { BusyButton } from './BusyButton.tsx'
import { Button } from '../../kit/ui/button.tsx'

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
  const [error, setError] = useState<string | null>(null)

  return (
    <Dialog
      initialFocus="[data-initial-focus]"
      onDismiss={onCancel}
      className="confirm"
      aria-labelledby="confirm-title"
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
        <Button data-initial-focus onClick={onCancel}>
          Cancel
        </Button>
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
    </Dialog>
  )
}

/** Says that something went wrong, and what. OK, Enter or Escape closes it. */
export function Alert({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {

  return (
    <Dialog
      initialFocus="[data-initial-focus]"
      onDismiss={onClose}
      className="confirm"
      role="alertdialog"
      aria-labelledby="alert-title"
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
        <Button data-initial-focus onClick={onClose}>
          OK
        </Button>
      </div>
    </Dialog>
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
  const [value, setValue] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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
    <Dialog
      initialFocus="input" selectInitial
      onDismiss={onCancel}
      className="confirm"
      aria-labelledby="name-title"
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
          <Input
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
          <Button  onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? busyAction : action}
          </Button>
        </div>
      </form>
    </Dialog>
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
  const ref = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const choices = [...groups.filter((group) => group !== current), ...(current ? [null] : [])]

  /** The field and the choices, in the order Up and Down walk them. */
  const lines = () => [...(ref.current?.querySelectorAll<HTMLElement>('input, .move-choice') ?? [])]

  return (
    <Dialog
      ref={ref} initialFocus="input"
      onDismiss={onCancel}
      className="confirm"
      aria-labelledby="move-title"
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
          <Input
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
                <Button variant="chrome" type="button" className="move-choice" onClick={() => onMove(group)}>
                  {group ?? 'No folder'}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="confirm-actions">
          <Button  onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Make folder
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
