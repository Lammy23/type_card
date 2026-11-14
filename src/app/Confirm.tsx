import { useEffect, useRef, useState, type ReactNode } from 'react'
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
