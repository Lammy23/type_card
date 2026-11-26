// From the Lammy 10K kit. Change it there, not here.
import type { ComponentProps, ReactNode } from 'react'
import { WindowBar } from './WindowBar.tsx'

interface Props extends ComponentProps<'div'> {
  /** Whether the program is in its own window (see WindowBar). */
  desktop: boolean
  /** What the window's bar holds. */
  bar: ReactNode
  barClassName?: string
  /** What the status bar holds. Left out, there is no status bar. The maker's mark is added at its end. */
  status?: ReactNode
}

/**
 * The shell every working screen sits in: the window's bar along the top, the
 * program's own parts under it, and the standing facts along the bottom. Which
 * parts scroll, and whether there is a sidebar or tabs, is the program's.
 */
export function Frame({ desktop, bar, barClassName, status, children, className, ...props }: Props) {
  return (
    <div className={['frame', className].filter(Boolean).join(' ')} {...props}>
      <WindowBar desktop={desktop} className={barClassName}>
        {bar}
      </WindowBar>
      {children}
      {status !== undefined && (
        <footer className="status">
          {status}
          <span className="status-gap" />
          {/* The maker's mark, small and in a corner, as on everything else of theirs. */}
          <span className="mark" translate="no" title="Made by Lammy 10K">
            10K
          </span>
        </footer>
      )}
    </div>
  )
}
