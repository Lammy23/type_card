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
  const dialog = document.querySelector('dialog[open]')
  const root = dialog ? roots.findLast((candidate) => dialog.contains(candidate)) : roots.at(-1)
  if (!root) return null
  if (root.dataset.arrowNav === 'focus' && !root.contains(document.activeElement)) return null
  return root
}

/** Listen once, for the whole app. Screens opt in with `data-arrow-nav`. */
export function useArrowNav(): void {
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
