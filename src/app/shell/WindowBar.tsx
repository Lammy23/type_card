import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect, useState, type ReactNode } from 'react'
import { isDesktop } from '../../vault/index.ts'
import { isMac } from './desktop.ts'

/** The app's name, in the brand's display face. */
export function Wordmark() {
  return (
    <span className="wordmark" translate="no">
      Type Card
    </span>
  )
}

/**
 * The bar along the top of the window. The window has no titlebar of the
 * system's, so this is what it is dragged by, and double-clicking it fills
 * the screen. The bar itself drags, and so does anything in it marked
 * `data-tauri-drag-region`; a button in it is a button.
 *
 * On Windows the three window buttons are at its right end. macOS draws its
 * own over the left end, and the stylesheet leaves room for them.
 */
export function WindowBar({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <header className={className ? `titlebar ${className}` : 'titlebar'} data-tauri-drag-region>
      {children}
      <div className="titlebar-end" data-tauri-drag-region>
        {isDesktop && !isMac && <WindowButtons />}
      </div>
    </header>
  )
}

/** A screen that has the whole window: its bar, and under it the one part that scrolls. */
export function Window({ bar, children }: { bar?: ReactNode; children: ReactNode }) {
  return (
    <div className="window">
      <WindowBar>{bar ?? <Wordmark />}</WindowBar>
      {children}
    </div>
  )
}

/** Minimise, maximise and close, drawn as Windows draws them. They are for the mouse: the keyboard has the system's own keys for all three. */
function WindowButtons() {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    const window = getCurrentWindow()
    let over = false
    let stop = () => {}
    const read = () => {
      window.isMaximized().then(
        (now) => {
          if (!over) setMaximized(now)
        },
        () => {},
      )
    }
    read()
    void window.onResized(read).then((unlisten) => {
      if (over) unlisten()
      else stop = unlisten
    })
    return () => {
      over = true
      stop()
    }
  }, [])

  const window = getCurrentWindow()
  return (
    <div className="window-buttons">
      <button type="button" tabIndex={-1} aria-label="Minimise" onClick={() => void window.minimize()}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 5h10" stroke="currentColor" fill="none" />
        </svg>
      </button>
      <button type="button" tabIndex={-1} aria-label={maximized ? 'Restore' : 'Maximise'} onClick={() => void window.toggleMaximize()}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          {maximized ? (
            <path d="M2.5 2.5v-2h7v7h-2M.5 2.5h7v7h-7z" stroke="currentColor" fill="none" />
          ) : (
            <path d="M.5.5h9v9h-9z" stroke="currentColor" fill="none" />
          )}
        </svg>
      </button>
      <button type="button" tabIndex={-1} className="window-close" aria-label="Close" onClick={() => void window.close()}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 0l10 10M10 0L0 10" stroke="currentColor" fill="none" />
        </svg>
      </button>
    </div>
  )
}
