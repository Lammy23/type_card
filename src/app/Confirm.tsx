import { useEffect, useRef, useState, type ReactNode } from 'react'
import { setNameProblem, SET_NAME_MAX } from '../vault/vault.ts'
import { BusyButton } from './BusyButton.tsx'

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
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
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
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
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
 * Asks for a set's new name, with the old one in the field, chosen, so typing
 * replaces it. Enter renames, Escape leaves it as it was.
 */
export function RenameSet({ name, onRename, onCancel }: { name: string; onRename: (name: string) => Promise<void>; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(name)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    inputRef.current?.select()
    return () => dialog?.close()
  }, [])

  const submit = async () => {
    const problem = setNameProblem(value)
    if (problem) {
      setError(problem)
      return
    }
    if (value.trim() === name) {
      onCancel()
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onRename(value.trim())
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="rename-title"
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
      <h2 id="rename-title">Rename set</h2>
      <form
        className="confirm-body"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <label className="field rename-field">
          <span>Name</span>
          <input
            ref={inputRef}
            value={value}
            maxLength={SET_NAME_MAX + 20}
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
            {busy ? 'Renaming…' : 'Rename'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
