// From the Lammy 10K kit. Change it there, not here.
import { useEffect } from 'react'

/**
 * Moving about a screen with the keyboard alone. The program calls
 * `useArrowNav()` once, and marks what is to be walked.
 *
 * A screen that marks its root with `data-arrow-nav` gets Up and Down (and
 * K and J) to step through its controls in order, the way Tab does but
 * without leaving the screen. Left and Right are left to the control: they
 * move a slider, and flip a switch. A root marked `data-arrow-nav="focus"` is
 * only walked while the focus is inside it, for a part that shares the window
 * with something else the same keys move through.
 *
 * When Tab has taken the focus out of the walked part (onto the titlebar, say),
 * J or K first brings it back to the control there that last had it, and the
 * next one steps on (see `useTabReturn`).
 *
 * A text field the keys walked into (J, K, the arrows, Enter into a pane) is resting: it shows its
 * value but takes no typing until the person means to type in it (Enter, F2,
 * a click, a key that is not a stepping one, a paste, a composition). Tab
 * is the ordinary way into a field, and starts editing at once. Until
 * then J and K step on through it, as Up and Down do, so a held J is never
 * typed into the first field it comes to. A number field takes no letters, so
 * J and K always step in one. Programmatic focus (a search the person asked
 * for) starts out editing.
 */

/**
 * What Up and Down step through. A control taken out of the tab order is left
 * out too: a grid can keep one cell in it and walk the rest with its own
 * arrow keys, so all its cells are one stop.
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

/** A field that takes digits only: it has no use for letters, so J and K are never typed in it. */
function isNumeric(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.inputMode === 'numeric'
}

/** Whether the field is one the keys reached and the person has not yet started typing in. */
export function isResting(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.dataset.resting !== undefined
}

/** Whether letters typed now would go into this: a text field that is not numeric and not resting. */
export function isTyping(target: EventTarget | null): boolean {
  return isTextField(target) && !isNumeric(target) && !isResting(target)
}

/** Whether this field is one the person is, or could be, typing in just now. Digits count in a number field. */
export function isEditing(target: EventTarget | null): boolean {
  return isTextField(target) && !isResting(target)
}

/** Put a field the keys have reached to rest. Anything else is left alone. */
export function markResting(element: Element | null): void {
  if (element instanceof HTMLElement && isTextField(element)) element.dataset.resting = ''
}

/**
 * What to do with a key in a resting field: it stays resting (`rest`), starts
 * editing and is typed (`type`), or starts editing without being typed (`begin`).
 */
export function restingKey(key: string, mods: { ctrl?: boolean; meta?: boolean; alt?: boolean }): 'rest' | 'type' | 'begin' {
  if (key === 'Enter' || key === 'F2') return 'begin'
  if (mods.ctrl || mods.meta || mods.alt) return 'rest'
  // A paste or a select-all is the person's own act; Ctrl+V and the rest never get here as plain keys.
  if (key.length === 1 && key.toLowerCase() !== 'j' && key.toLowerCase() !== 'k') return 'type'
  if (key === 'Backspace' || key === 'Delete' || key === 'Process') return 'type'
  return 'rest'
}

/** Which way a key steps: 1 for down, -1 for up, 0 if it is not a stepping key here. */
export function stepOf(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>): -1 | 0 | 1 {
  if (event.ctrlKey || event.metaKey || event.altKey) return 0
  if (event.key === 'ArrowDown') return 1
  if (event.key === 'ArrowUp') return -1
  // Letters only step when they are not being typed into something.
  if (isTyping(event.target)) return 0
  const key = event.key.toLowerCase()
  return key === 'j' ? 1 : key === 'k' ? -1 : 0
}

/**
 * Keeps a resting field resting until the person means to type: see the top of
 * this file. Runs before every other key handler, so a key that starts editing
 * is already typing when the rest of the app sees it.
 */
function useRestingFields(): void {
  useEffect(() => {
    const wake = (target: EventTarget | null) => {
      if (target instanceof HTMLElement) delete target.dataset.resting
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isResting(event.target) || event.isComposing) return
      const action = restingKey(event.key, { ctrl: event.ctrlKey, meta: event.metaKey, alt: event.altKey })
      if (action === 'rest') return
      wake(event.target)
      if (action === 'begin') {
        // Enter is the way in, not a character, and not the Stepper's commit.
        event.preventDefault()
        event.stopPropagation()
        if (event.target instanceof HTMLInputElement) event.target.select()
      }
    }
    // Whatever gets past the keys: a paste, a composition, the menu's Paste, or a held letter that was not stepped.
    const onBeforeInput = (event: InputEvent) => {
      if (!isResting(event.target)) return
      if (event.inputType === 'insertText' && /^[jk]$/i.test(event.data ?? '')) event.preventDefault()
      else wake(event.target)
    }
    const onWake = (event: Event) => wake(event.target)
    window.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('beforeinput', onBeforeInput, true)
    document.addEventListener('compositionstart', onWake, true)
    document.addEventListener('pointerdown', onWake, true)
    document.addEventListener('focusout', onWake, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('beforeinput', onBeforeInput, true)
      document.removeEventListener('compositionstart', onWake, true)
      document.removeEventListener('pointerdown', onWake, true)
      document.removeEventListener('focusout', onWake, true)
    }
  }, [])
}

/** The walked part of the window, wherever the focus is. A panel open over the frame takes over from what is behind it. */
function walkedPart(): HTMLElement | null {
  const roots = [...document.querySelectorAll<HTMLElement>('[data-arrow-nav]')]
  const dialog = [...document.querySelectorAll('[data-modal-content]')].at(-1)
  return (dialog ? roots.findLast((candidate) => dialog.contains(candidate)) : roots.at(-1)) ?? null
}

/**
 * The part of the window the stepping keys walk just now, or null when they
 * are not for stepping. A root marked `data-arrow-nav="focus"` only has them
 * while the focus is inside it.
 */
function navRoot(): HTMLElement | null {
  const root = walkedPart()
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
 * Keeps the focus from being lost. A button that goes once pressed (a reset,
 * once there is nothing to reset), or is disabled at its limit (a minus, at
 * the lowest value), leaves the focus on nothing, where no key reaches any screen and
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

/** Move the focus to a control as walking does: a text field is left resting. */
function walkTo(control: HTMLElement): void {
  control.focus()
  markResting(control)
  control.scrollIntoView({ block: 'nearest' })
}

/**
 * The way back after Tab. Tab can take the focus out of the walked part; the
 * next J or K returns it to the control that had it there, or to what has taken
 * that control's place (see `standIn`). Only Tab counts: a click, or the
 * program moving the focus, is meant, and forgets the way back. J being typed
 * into a field outside is left alone, and so are the arrows.
 */
function useTabReturn(): void {
  useEffect(() => {
    // The control Tab left from, and where the focus has got to since (`at`).
    let away: (Kept & { at: EventTarget }) | null = null
    let tabbing = false

    const onKeyDown = (event: KeyboardEvent) => {
      const chord = event.ctrlKey || event.metaKey || event.altKey
      tabbing = event.key === 'Tab' && !chord
      const active = document.activeElement
      if (tabbing) {
        const part = walkedPart()
        if (part && active instanceof HTMLElement && part.contains(active)) away = { element: active, scope: part, controls: controlsIn(part), at: active }
        return
      }
      const key = event.key.toLowerCase()
      if (!away || event.defaultPrevented || (key !== 'j' && key !== 'k') || stepOf(event) === 0) return
      if (walkedPart() !== away.scope || away.scope.contains(active) || controlsIn(away.scope).length === 0) return
      const back = usable(away.element) ? away.element : standIn(away)
      if (!back) return
      // Taken before the program's own handlers, which leave a prevented key alone.
      event.preventDefault()
      walkTo(back)
    }
    const onKeyUp = () => {
      tabbing = false
    }
    const onFocusIn = (event: FocusEvent) => {
      // The same element again is the window being come back to, not a move.
      if (!away || !event.target || event.target === away.at) return
      if (tabbing && !away.scope.contains(event.target as Node)) away.at = event.target
      else away = null
    }
    const onPointerDown = () => {
      tabbing = false
      away = null
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [])
}

/** Listen once, for the whole app. Screens opt in with `data-arrow-nav`. */
export function useArrowNav(): void {
  useFocusKeeper()
  useRestingFields()
  useTabReturn()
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
        walkTo(controls[next])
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
