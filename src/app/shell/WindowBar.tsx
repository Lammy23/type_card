import { Button } from '../../kit/ui/button.tsx'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect, useState, type ReactNode } from 'react'
import { isDesktop } from '../../vault/index.ts'
import { Icon } from '../../kit/icons.tsx'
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
      <Button variant="chrome" type="button" tabIndex={-1} aria-label="Minimise" onClick={() => void window.minimize()}>
        <Icon name="minimise" size={12} />
      </Button>
      <Button variant="chrome" type="button" tabIndex={-1} aria-label={maximized ? 'Restore' : 'Maximise'} onClick={() => void window.toggleMaximize()}>
        <Icon name={maximized ? 'restore' : 'maximise'} size={12} />
      </Button>
      <Button variant="chrome" type="button" tabIndex={-1} className="window-close" aria-label="Close" onClick={() => void window.close()}>
        <Icon name="close" size={12} />
      </Button>
    </div>
  )
}
