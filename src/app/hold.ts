import { useEffect } from 'react'

/**
 * Press and hold to repeat, for buttons that make a small step that is safe
 * to take many times and easy to take back: more, fewer, up, down.
 *
 * A button opts in with `data-repeat`. Pressed with the mouse it acts at
 * once, not on release. Held with the mouse, or with Space or Enter, it then
 * waits as a held key does, repeats, and
 * speeds up the longer it is held, like the arrows on a Windows spin box.
 * It stops when let go, when the pointer leaves it, or when it is disabled
 * because it reached its limit. Buttons that start, open, delete or switch
 * something never opt in.
 */

/** How long a press must last before it starts repeating. */
export const HOLD_DELAY_MS = 400
/** The time between repeats at first, and once the hold has gone on a while. */
export const REPEAT_MS = { slow: 110, fast: 45 } as const
/** Repeats before the pace picks up. */
const SPEED_UP_AFTER = 8

const SELECTOR = 'button[data-repeat]'

function repeatable(target: EventTarget | null): HTMLButtonElement | null {
  if (!(target instanceof Element)) return null
  const button = target.closest<HTMLButtonElement>(SELECTOR)
  return button && !button.disabled ? button : null
}

/** Listen once, for the whole app. */
export function useHoldRepeat(): void {
  useEffect(() => {
    let timer = 0
    let held: HTMLButtonElement | null = null
    /** The press has acted already, so the click the browser sends on release would be one too many. */
    let swallowClick: HTMLButtonElement | null = null
    /** Space activates a button when it comes up, so after a held Space that last activation is dropped. */
    let spaceRepeated = false

    const stop = () => {
      window.clearTimeout(timer)
      held = null
    }

    const start = (button: HTMLButtonElement) => {
      stop()
      held = button
      let count = 0
      const tick = () => {
        if (held !== button || button.disabled || !button.isConnected) return stop()
        button.click()
        swallowClick = button
        count++
        timer = window.setTimeout(tick, count >= SPEED_UP_AFTER ? REPEAT_MS.fast : REPEAT_MS.slow)
      }
      timer = window.setTimeout(tick, HOLD_DELAY_MS)
    }

    const onPointerDown = (event: PointerEvent) => {
      swallowClick = null
      if (event.button !== 0) return
      const button = repeatable(event.target)
      if (!button) return
      button.click()
      swallowClick = button
      start(button)
    }
    const onPointerEnd = () => stop()
    const onPointerLeave = (event: PointerEvent) => {
      if (held && event.target === held) stop()
    }
    // The press acted when it went down, so the click that comes on release is dropped.
    const onClick = (event: MouseEvent) => {
      if (!swallowClick || !event.isTrusted) return
      const button = swallowClick
      swallowClick = null
      if (event.target instanceof Node && button.contains(event.target)) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }

    /**
     * Where a held Space or Enter went down. When the button it holds is
     * disabled at its limit the focus moves on to the one beside it (see
     * keys.ts), and the key, still held, must not start pressing that one:
     * Fewer held to the fewest would otherwise press More, and back again.
     */
    let keyedOn: EventTarget | null = null

    // A held key sends keydown again and again. Each repeat is one step.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== ' ' && event.key !== 'Enter') return
      if (!event.repeat) {
        keyedOn = event.target
        return
      }
      if (event.target !== keyedOn) {
        if (event.target instanceof HTMLButtonElement) event.preventDefault()
        return
      }
      const button = repeatable(event.target)
      if (!button) return
      event.preventDefault()
      button.click()
      if (event.key === ' ') spaceRepeated = true
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== ' ' && event.key !== 'Enter') return
      const moved = keyedOn !== null && event.target !== keyedOn
      keyedOn = null
      if (event.key !== ' ') return
      // Space presses a button when it comes up: not one it did not go down on.
      if (moved && event.target instanceof HTMLButtonElement) event.preventDefault()
      if (!spaceRepeated) return
      spaceRepeated = false
      if (repeatable(event.target)) event.preventDefault()
    }

    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointerup', onPointerEnd, true)
    window.addEventListener('pointercancel', onPointerEnd, true)
    window.addEventListener('pointerleave', onPointerLeave, true)
    window.addEventListener('blur', stop)
    window.addEventListener('click', onClick, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    return () => {
      stop()
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointerup', onPointerEnd, true)
      window.removeEventListener('pointercancel', onPointerEnd, true)
      window.removeEventListener('pointerleave', onPointerLeave, true)
      window.removeEventListener('blur', stop)
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
    }
  }, [])
}
