import { Button } from '../../kit/ui/button.tsx'
import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react'
import { carryDialogFocus } from '../../kit/ui/dialog.tsx'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuItem } from '../../kit/ui/dropdown-menu.tsx'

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

/** The line the arrows land on: the next one that can be chosen, going round. */
export function nextLine(items: readonly Pick<MenuItem, 'disabled'>[], from: number, step: 1 | -1): number {
  for (let moved = 1; moved <= items.length; moved++) {
    const at = (((from + step * moved) % items.length) + items.length) % items.length
    if (!items[at].disabled) return at
  }
  return from
}

/** The program's own right-click menu, with arrow and J/K navigation. */
export function ContextMenu({ at, label, items, onClose }: { at: MenuPoint; label: string; items: readonly MenuItem[]; onClose: () => void }) {
  const before = useRef(document.activeElement)
  const lines = useRef<(HTMLDivElement | null)[]>([])
  useEffect(() => {
    const frame = requestAnimationFrame(() => lines.current[nextLine(items, -1, 1)]?.focus())
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <DropdownMenu open onOpenChange={(open) => { if (!open) onClose() }}>
      <DropdownMenuTrigger asChild>
        <Button variant="chrome" type="button" aria-hidden="true" tabIndex={-1} className="menu-anchor" style={{ left: at.x, top: at.y }} />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent
          className="menu" data-modal-content="" aria-label={label} side="bottom" align="start" collisionPadding={4} loop
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const target = before.current
            const other = [...document.querySelectorAll<HTMLElement>('[data-modal-content]')].findLast((node) => node !== event.target)
            if (target instanceof HTMLElement && target.isConnected && (!other || other.contains(target))) target.focus()
            else if (!other) document.querySelector<HTMLElement>('.side nav [aria-current="page"]')?.focus()
          }}
          onKeyDown={(event) => {
            event.stopPropagation()
            const key = event.key.toLowerCase()
            if (key === 'j' || key === 'k') {
              event.preventDefault()
              const current = lines.current.findIndex((line) => line === document.activeElement)
              lines.current[nextLine(items, current, key === 'j' ? 1 : -1)]?.focus()
            } else if (key === 'tab') event.preventDefault()
          }}
        >
          {items.map((item, index) => (
            <DropdownMenuItem key={item.label} ref={(line) => { lines.current[index] = line }}
              className="menu-item" data-danger={item.danger || undefined} data-divided={item.divided || undefined}
              disabled={Boolean(item.disabled)} title={item.disabled} onSelect={() => { carryDialogFocus(before.current); onClose(); item.run() }}>
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  )
}
