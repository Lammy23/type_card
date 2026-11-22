import { Button, type ButtonProps } from '../../kit/ui/button.tsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  /** What the button does. If it returns a promise, the button is busy until that settles. */
  onClick: () => void | Promise<void>
  children: ReactNode
  /** What the button says while it works, such as "Adding…". */
  busyLabel?: string
  className?: string
  variant?: ButtonProps['variant']
  disabled?: boolean
  /** Busy because of something outside the button, such as a form being sent. */
  busy?: boolean
  type?: 'button' | 'submit'
  id?: string
  title?: string
}

/**
 * A button that shows it is working. From the click until the work is done
 * it is disabled, dimmed, and carries a spinner, so a slow job such as
 * copying sets into a vault never looks like a click that did nothing, and
 * cannot be started twice.
 */
export function BusyButton({ onClick, children, busyLabel, className, variant, disabled, busy, type = 'button', id, title }: Props) {
  const [working, setWorking] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const isBusy = working || busy === true
  const run = () => {
    if (isBusy) return
    const result = onClick()
    if (!(result instanceof Promise)) return
    setWorking(true)
    void result.finally(() => {
      // The work may have replaced the screen the button was on.
      if (alive.current) setWorking(false)
    })
  }

  return (
    <Button
      id={id}
      variant={variant}
      type={type}
      title={title}
      className={className}
      disabled={disabled || isBusy}
      data-busy={isBusy || undefined}
      aria-busy={isBusy || undefined}
      onClick={type === 'submit' ? undefined : run}
    >
      {isBusy && <span className="spinner" aria-hidden="true" />}
      {isBusy && busyLabel ? busyLabel : children}
    </Button>
  )
}
