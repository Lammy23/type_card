// From the Lammy 10K kit. Change it there, not here.
// shadcn Dialog, adapted to the house desktop tokens and focus rules.
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useRef, type ComponentProps, type Ref } from 'react'

let nextReturnFocus: Element | null = null

/** Carry a menu's original focus into a dialog opened by its action. */
export function carryDialogFocus(target: Element | null) {
  nextReturnFocus = target
  setTimeout(() => { if (nextReturnFocus === target) nextReturnFocus = null }, 0)
}

/**
 * Where the focus goes when a dialog or a menu closes: back to where it was.
 * If what was done on the way out has already put it somewhere else, such as a
 * command from Find that goes to a field, it stays there. If where it was is
 * gone and nothing else modal is open, it goes to the element the program marks
 * with `data-focus-home`, if it marks one.
 */
export function restoreFocus(before: Element | null, closing: EventTarget | null) {
  const now = document.activeElement
  // This runs after the dialog has gone, so the focus may have been placed on purpose since.
  if (now && now !== document.body && !(closing instanceof Node && closing.contains(now))) return
  const other = [...document.querySelectorAll<HTMLElement>('[data-modal-content]')].findLast((node) => node !== closing)
  if (before instanceof HTMLElement && before !== document.body && before.isConnected && (!other || other.contains(before))) before.focus()
  else if (!other) document.querySelector<HTMLElement>('[data-focus-home]')?.focus()
}

export function Dialog({ children, initialFocus, selectInitial, onDismiss, onEscape, light = true, ref, ...props }: ComponentProps<typeof DialogPrimitive.Content> & {
  initialFocus: string
  selectInitial?: boolean
  onDismiss: () => void
  onEscape?: () => void
  /** Whether a click outside the dialog dismisses it. */
  light?: boolean
  ref?: Ref<HTMLDivElement>
}) {
  const before = useRef(nextReturnFocus ?? document.activeElement)
  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        {/* A press on the dimmed window leaves the focus in the dialog, so its keys go on working. */}
        <DialogPrimitive.Overlay className="dialog-overlay" onMouseDown={(event) => event.preventDefault()} />
        <DialogPrimitive.Content
          {...props}
          ref={ref}
          data-modal-content=""
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            const target = (event.target as HTMLElement).querySelector<HTMLElement>(initialFocus)
            target?.focus()
            if (selectInitial && target instanceof HTMLInputElement) target.select()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            restoreFocus(before.current, event.currentTarget)
          }}
          onEscapeKeyDown={(event) => {
            // Radix observes Escape during document capture, before the field
            // can discard its draft. Let that field handle this key itself.
            if (document.activeElement?.matches('[data-escape-draft]')) {
              event.preventDefault()
              return
            }
            event.preventDefault(); event.stopPropagation(); (onEscape ?? onDismiss)()
          }}
          onPointerDownOutside={(event) => { event.preventDefault(); if (light) onDismiss() }}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
