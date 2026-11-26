// From the Lammy 10K kit. Change it there, not here.
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from './icons.tsx'
import { isMac } from './platform.ts'
import { Button } from './ui/button.tsx'

/** The program's name, in the brand's display face. */
export function Wordmark({ name }: { name: string }) {
  return (
    <span className="wordmark" translate="no">
      {name}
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
 * own over the left end, and the stylesheet leaves room for them. `desktop`
 * says the program is in its own window; in a browser there are no buttons.
 */
export function WindowBar({ desktop, className, children }: { desktop: boolean; className?: string; children?: ReactNode }) {
  return (
    <header className={className ? `titlebar ${className}` : 'titlebar'} data-tauri-drag-region>
      {children}
      <div className="titlebar-end" data-tauri-drag-region>
        {desktop && !isMac && <WindowButtons />}
      </div>
    </header>
  )
}

/** A screen that has the whole window: its bar, and under it the one part that scrolls. */
export function Window({ desktop, bar, children }: { desktop: boolean; bar: ReactNode; children: ReactNode }) {
  return (
    <div className="window">
      <WindowBar desktop={desktop}>{bar}</WindowBar>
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
