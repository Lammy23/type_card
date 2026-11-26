// From the Lammy 10K kit. Change it there, not here.
import { useId, useState, type ReactNode } from 'react'
import { BusyButton } from './BusyButton.tsx'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'

interface Props {
  title: string
  children?: ReactNode
  /** The words on the button that does it, such as "Delete". */
  action: string
  /** What that button says while it works. Left out, it keeps its words. */
  busyLabel?: string
  /** Whether what it does cannot be taken back. The button is then drawn as a warning, and otherwise as the primary one. */
  danger?: boolean
  /** Whether a click outside the question cancels it. */
  light?: boolean
  onConfirm: () => void | Promise<void>
  onCancel: () => void
}

/**
 * Asks before something that cannot be taken back. Cancel has the focus, so
 * Enter pressed out of habit does nothing harmful. Escape cancels. If
 * `onConfirm` fails, the question stays open and says what went wrong.
 */
export function Confirm({ title, children, action, busyLabel, danger = true, light = true, onConfirm, onCancel }: Props) {
  const id = useId()
  const [error, setError] = useState<string | null>(null)

  return (
    <Dialog
      initialFocus="[data-initial-focus]"
      onDismiss={onCancel}
      light={light}
      className="confirm"
      aria-labelledby={id}
      onKeyDown={(event) => {
        // The screen behind has its own keys. None of them should reach it while this is open.
        // Escape is the Dialog's to answer (onDismiss), so it cancels once.
        event.stopPropagation()
      }}
    >
      <h2 id={id}>{title}</h2>
      {children && <div className="confirm-body">{children}</div>}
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
          variant={danger ? 'danger' : 'primary'}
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
