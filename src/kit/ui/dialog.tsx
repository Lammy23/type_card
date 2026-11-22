// Shadcn Dialog, adapted to the application's desktop tokens and focus rules.
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useRef, type ComponentProps, type Ref } from 'react'

let nextReturnFocus: Element | null = null

/** Carry a menu's original focus into a dialog opened by its action. */
export function carryDialogFocus(target: Element | null) {
  nextReturnFocus = target
  setTimeout(() => { if (nextReturnFocus === target) nextReturnFocus = null }, 0)
}

export function Dialog({ children, initialFocus, selectInitial, onDismiss, onEscape, ref, ...props }: ComponentProps<typeof DialogPrimitive.Content> & {
  initialFocus: string
  selectInitial?: boolean
  onDismiss: () => void
  onEscape?: () => void
  ref?: Ref<HTMLDivElement>
}) {
  const before = useRef(nextReturnFocus ?? document.activeElement)
  return (
    <DialogPrimitive.Root open>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-overlay" />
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
            const target = before.current
            const other = [...document.querySelectorAll<HTMLElement>('[data-modal-content]')].findLast((node) => node !== event.currentTarget)
            if (target instanceof HTMLElement && target !== document.body && target.isConnected && (!other || other.contains(target))) target.focus()
            else if (!other) document.querySelector<HTMLElement>('.side nav [aria-current="page"]')?.focus()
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
          onPointerDownOutside={(event) => { event.preventDefault(); onDismiss() }}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
