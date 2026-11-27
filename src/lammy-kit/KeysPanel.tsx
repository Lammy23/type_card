// From the Lammy 10K kit. Change it there, not here.
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'
import './keys-panel.css'

export interface KeyRow {
  /** The keys that do it. Each inner list is one way, shown as key caps side by side; the ways are joined by "or". */
  keys: readonly (readonly string[])[]
  does: string
  /** A key the person can move. Its caps are marked. */
  own?: boolean
}

export interface KeySection {
  title: string
  /** Whether these are the keys of the place the panel was opened from. */
  here?: boolean
  rows: readonly KeyRow[]
}

interface Props {
  /** Drawn in the order given, so put the keys of the place the person is in first. */
  sections: readonly KeySection[]
  onClose: () => void
  title?: string
  /** A line under the list. */
  footer?: ReactNode
  /** Keys besides Escape that close the panel, such as the one that opened it. */
  closesOn?: (event: KeyboardEvent) => boolean
}

/** Every key, in a panel that opens over whatever is on screen. J and K scroll it. */
export function KeysPanel({ sections, onClose, title = 'Keys', footer, closesOn }: Props) {
  const id = useId()
  const bodyRef = useRef<HTMLDivElement>(null)

  return (
    <Dialog
      initialFocus=".keys-body"
      onDismiss={onClose}
      className="keys"
      aria-labelledby={id}
      onKeyDown={(event) => {
        // Escape is the Dialog's to answer (onDismiss).
        if (closesOn?.(event)) {
          event.preventDefault()
          onClose()
        } else if (!event.ctrlKey && !event.altKey && !event.metaKey && (event.key === 'j' || event.key === 'k')) {
          bodyRef.current?.scrollBy({ top: event.key === 'j' ? 80 : -80 })
        }
        // What is behind has its own keys. None of them should reach it while this is open.
        event.stopPropagation()
      }}
    >
      <header className="keys-head">
        <h2 id={id}>{title}</h2>
        <Button variant="quiet" onClick={onClose}>
          Esc
        </Button>
      </header>
      <div className="keys-body" ref={bodyRef} tabIndex={-1}>
        {/* The columns (one or two, by the room there is) are on a box of their own, as tall as it needs to be, so the list scrolls down and never sideways. */}
        <div className="keys-columns">
          {sections.map((section) => (
            <section key={section.title} className="keys-group">
              <h3 className="eyebrow">
                {section.title}
                {section.here && <span className="keys-here">where you are</span>}
              </h3>
              <dl>
                {section.rows.map((row) => (
                  <div key={`${row.keys.flat().join(' ')} ${row.does}`}>
                    <dt>
                      {row.keys.map((way, index) => (
                        <span key={way.join(' ')} className="keys-way">
                          {index > 0 && <span className="keys-or">or</span>}
                          {way.map((cap) => (
                            <kbd key={cap} data-own={row.own || undefined}>
                              {cap}
                            </kbd>
                          ))}
                        </span>
                      ))}
                    </dt>
                    <dd>{row.does}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
      {footer && <footer className="keys-foot">{footer}</footer>}
    </Dialog>
  )
}
