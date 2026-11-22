import { useEffect } from 'react'

/**
 * Moving about a screen with the keyboard alone.
 *
 * A screen that marks its root with `data-arrow-nav` gets Up and Down (and
 * K and J) to step through its controls in order, the way Tab does but
 * without leaving the screen. Left and Right are left to the control: they
 * move a slider, and flip a switch. Typing in a text field is never taken.
 */

/**
 * What Up and Down step through. A control taken out of the tab order is left
 * out too: the mastery grid keeps one cell in it and walks the rest with the
 * arrows, so its 249 cells are one stop and not 249.
 */
const CONTROLS = ['button:not(:disabled)', 'input:not(:disabled)', 'select:not(:disabled)', 'a[href]', '[tabindex]']
  .map((selector) => `${selector}:not([tabindex="-1"])`)
  .join(', ')

/** The first control Up and Down would step to inside `root`, if it has one. */
export function firstControl(root: HTMLElement | null): HTMLElement | null {
  return [...(root?.querySelectorAll<HTMLElement>(CONTROLS) ?? [])].find((control) => control.offsetParent !== null) ?? null
}

function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'submit'].includes(target.type)
}

/** Which way a key steps: 1 for down, -1 for up, 0 if it is not a stepping key here. */
export function stepOf(event: KeyboardEvent): -1 | 0 | 1 {
  if (event.ctrlKey || event.metaKey || event.altKey) return 0
  if (event.key === 'ArrowDown') return 1
  if (event.key === 'ArrowUp') return -1
  // Letters only step when they are not being typed into something.
  if (isTextField(event.target)) return 0
  const key = event.key.toLowerCase()
  return key === 'j' ? 1 : key === 'k' ? -1 : 0
}

/**
 * The part of the window the stepping keys walk just now, or null when they
 * are not for stepping. A panel open over the frame takes them from what is
 * behind it. A root marked `data-arrow-nav="focus"` only has them while the
 * focus is inside it: that is the frame's pane, which shares the window with
 * a sidebar the same keys walk.
 */
function navRoot(): HTMLElement | null {
  const roots = [...document.querySelectorAll<HTMLElement>('[data-arrow-nav]')]
  const dialog = [...document.querySelectorAll('[data-modal-content]')].at(-1)
  const root = dialog ? roots.findLast((candidate) => dialog.contains(candidate)) : roots.at(-1)
  if (!root) return null
  if (root.dataset.arrowNav === 'focus' && !root.contains(document.activeElement)) return null
  return root
}

/**
 * The parts of the window the focus is kept within when what had it goes:
 * a screen or a section that the arrows walk, a panel, the sidebar's list.
 */
const SCOPE = '[data-arrow-nav], [data-modal-content], nav, aside, footer, .titlebar'

/** Whether the focus could rest on this now. */
function usable(element: HTMLElement): boolean {
  return element.isConnected && !element.matches(':disabled') && element.offsetParent !== null && !element.closest('[inert]')
}

function controlsIn(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(CONTROLS)].filter(usable)
}

/** What the focus was last on, the part of the window it was in, and that part's controls as they stood just before the last key or click. */
interface Kept {
  element: HTMLElement
  scope: HTMLElement
  controls: HTMLElement[]
}

/**
 * Where the focus goes when `kept.element` has gone, or been disabled, while
 * it had the focus. It takes the place the lost control had: the next control
 * after it, or the one before it at the end of a row. A control that has gone
 * from the page is placed by the controls that were around it. Where the
 * scope has nothing left, its open line (`aria-current`) or first control is
 * next, then the same in each part of the window around it.
 */
function standIn(kept: Kept): HTMLElement | null {
  // A text field only if there is nothing else: in one, J and K are letters and no longer walk.
  const all = controlsIn(kept.scope)
  const keys = all.filter((control) => !isTextField(control))
  const now = keys.length > 0 ? keys : all
  if (now.length > 0 && kept.element.isConnected) {
    // Still on the page, only disabled or hidden: its neighbours are where they were.
    return now.find((control) => kept.element.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING) ?? now.at(-1)!
  }
  if (now.length > 0) {
    const at = kept.controls.indexOf(kept.element)
    const before = kept.controls.slice(0, Math.max(0, at)).findLast((control) => now.includes(control))
    if (!before) return now[0]
    return now[now.indexOf(before) + 1] ?? before
  }
  for (let outer = kept.scope.parentElement?.closest<HTMLElement>(SCOPE); outer; outer = outer.parentElement?.closest<HTMLElement>(SCOPE)) {
    const current = outer.querySelector<HTMLElement>('[aria-current="page"]')
    if (current && usable(current)) return current
    const first = controlsIn(outer)[0]
    if (first) return first
  }
  return null
}

/**
 * Keeps the focus from being lost. A button that goes once pressed (Use 16,
 * once the setting is back at 16), or is disabled at its limit (Fewer, at the
 * fewest), leaves the focus on nothing, where no key reaches any screen and
 * the keyboard has no way back in. The focus moves instead to what stands in
 * its place (see `standIn`). When the whole part of the window has gone, a
 * screen changing or a panel closing, the focus is left to whatever comes next.
 */
function useFocusKeeper(): void {
  useEffect(() => {
    let kept: Kept | null = null

    const keep = (element: Element | null) => {
      if (!(element instanceof HTMLElement) || !element.matches(CONTROLS)) return
      const scope = element.parentElement?.closest<HTMLElement>(SCOPE)
      kept = scope ? { element, scope, controls: controlsIn(scope) } : null
    }
    const onFocusIn = (event: FocusEvent) => keep(event.target as Element | null)
    // What is around the focus is looked at again just before anything is done
    // that could change it, so the controls remembered are the ones that were there.
    const onAct = () => {
      if (kept && document.activeElement === kept.element) kept.controls = controlsIn(kept.scope)
    }

    const check = () => {
      if (!kept) return
      const active = document.activeElement
      // The focus went somewhere on purpose, or was put down by a click on nothing.
      if (active && active !== document.body && active !== kept.element) return
      if (active === kept.element && kept.element.isConnected && !kept.element.matches(':disabled')) return
      if (usable(kept.element) || !kept.scope.isConnected) return
      const next = standIn(kept)
      kept = null
      next?.focus()
    }

    // After every change to the page, once React has drawn it: what had the focus may be gone.
    const observer = new MutationObserver(check)
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'inert', 'tabindex'] })
    document.addEventListener('focusin', onFocusIn)
    window.addEventListener('keydown', onAct, true)
    window.addEventListener('pointerdown', onAct, true)
    return () => {
      observer.disconnect()
      document.removeEventListener('focusin', onFocusIn)
      window.removeEventListener('keydown', onAct, true)
      window.removeEventListener('pointerdown', onAct, true)
    }
  }, [])
}

/** Listen once, for the whole app. Screens opt in with `data-arrow-nav`. */
export function useArrowNav(): void {
  useFocusKeeper()
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      const root = navRoot()
      if (!root) return

      const step = stepOf(event)
      if (step !== 0) {
        // In a text field the arrows still step, so a form can be walked through.
        const controls = [...root.querySelectorAll<HTMLElement>(CONTROLS)].filter((el) => el.offsetParent !== null)
        if (controls.length === 0) return
        const here = controls.indexOf(document.activeElement as HTMLElement)
        const next = here < 0 ? (step > 0 ? 0 : controls.length - 1) : Math.max(0, Math.min(controls.length - 1, here + step))
        controls[next].focus()
        controls[next].scrollIntoView({ block: 'nearest' })
        event.preventDefault()
        return
      }

      // A switch is flipped by the arrow that points the way it would go.
      const target = event.target
      if (target instanceof HTMLButtonElement && target.getAttribute('role') === 'switch') {
        const on = target.getAttribute('aria-checked') === 'true'
        if ((event.key === 'ArrowRight' && !on) || (event.key === 'ArrowLeft' && on)) {
          target.click()
          event.preventDefault()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
