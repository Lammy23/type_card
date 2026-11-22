import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { returnFocus } from './Confirm.tsx'

/** One line of a menu. */
export interface MenuItem {
  label: string
  run: () => void
  /** Why it cannot be chosen now. Set, the line is there but greyed. */
  disabled?: string
  /** It takes something away, and says so in its colour. */
  danger?: boolean
  /** A hairline above it, setting it apart from the lines before. */
  divided?: boolean
}

/** Where a menu opens, in the window's pixels. */
export interface MenuPoint {
  x: number
  y: number
}

/**
 * Where the menu for a right-click opens: at the pointer. The menu key and
 * Shift+F10 come with a place on the line that has the focus, which is where
 * it opens for them. A place off the line, or none, puts it under the line.
 */
export function menuPoint(event: ReactMouseEvent<HTMLElement>): MenuPoint {
  const box = event.currentTarget.getBoundingClientRect()
  const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
  // A right-click comes as a pointer event with a pointer. The menu key's has none.
  const native = event.nativeEvent as Partial<PointerEvent>
  const fromKeys = native.pointerType === ''
  return inside && !fromKeys ? { x: event.clientX, y: event.clientY } : { x: box.left + 12, y: box.bottom }
}

/** Whether a click landed outside the box of `element`: on the dimmed window around a dialog. */
function outside(element: HTMLElement | null, event: ReactMouseEvent): boolean {
  const box = element?.getBoundingClientRect()
  return !box || event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

/** The line the arrows land on: the next one that can be chosen, going round. */
export function nextLine(items: readonly Pick<MenuItem, 'disabled'>[], from: number, step: 1 | -1): number {
  for (let moved = 1; moved <= items.length; moved++) {
    const at = (((from + step * moved) % items.length) + items.length) % items.length
    if (!items[at].disabled) return at
  }
  return from
}

/**
 * The program's own right-click menu. It is a dialog, so it has the
 * keyboard while it is open: Up and Down (or K and J) walk it, Enter
 * chooses, Escape or a click outside closes it, and the focus goes back to
 * where it was.
 */
export function ContextMenu({ at, label, items, onClose }: { at: MenuPoint; label: string; items: readonly MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const lines = useRef<(HTMLButtonElement | null)[]>([])
  const [place, setPlace] = useState(at)

  useEffect(() => {
    const dialog = ref.current
    const before = document.activeElement
    if (dialog && !dialog.open) dialog.showModal()
    lines.current[nextLine(items, -1, 1)]?.focus()
    return () => {
      dialog?.close()
      returnFocus(before)
    }
    // The menu is made afresh each time it opens, so this runs once.
  }, [])

  // Kept inside the window: a menu near the right or bottom edge opens to the left or above.
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect()
    if (!box) return
    const x = Math.max(4, Math.min(at.x, window.innerWidth - box.width - 4))
    const y = at.y + box.height > window.innerHeight - 4 ? Math.max(4, at.y - box.height) : at.y
    setPlace({ x, y })
  }, [at])

  const choose = (item: MenuItem) => {
    if (item.disabled) return
    onClose()
    item.run()
  }

  return (
    <dialog
      ref={ref}
      className="menu"
      aria-label={label}
      style={{ left: place.x, top: place.y }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // A click on the window around the menu, which is the dialog's backdrop, closes it.
      onClick={(event) => {
        if (event.target === ref.current && outside(ref.current, event)) onClose()
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        if (event.target === ref.current && outside(ref.current, event)) onClose()
      }}
      onKeyDown={(event) => {
        // The screen behind has its own keys. None of them reach it while the menu is open.
        event.stopPropagation()
        const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
        const at = lines.current.findIndex((line) => line === document.activeElement)
        const step = key === 'ArrowDown' || key === 'j' ? 1 : key === 'ArrowUp' || key === 'k' ? -1 : 0
        if (step !== 0) {
          event.preventDefault()
          lines.current[nextLine(items, at, step)]?.focus()
        } else if (key === 'Home' || key === 'End') {
          event.preventDefault()
          lines.current[key === 'Home' ? nextLine(items, -1, 1) : nextLine(items, items.length, -1)]?.focus()
        } else if (key === 'Escape') {
          event.preventDefault()
          onClose()
        } else if (key === 'Tab') {
          // The menu is walked with the arrows. Tab does not leave it for the window behind.
          event.preventDefault()
        }
      }}
    >
      <div role="menu" aria-label={label}>
        {items.map((item, index) => (
          <button
            key={item.label}
            ref={(line) => {
              lines.current[index] = line
            }}
            type="button"
            role="menuitem"
            className="menu-item"
            data-danger={item.danger || undefined}
            data-divided={item.divided || undefined}
            disabled={Boolean(item.disabled)}
            title={item.disabled}
            onClick={() => choose(item)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </dialog>
  )
}
