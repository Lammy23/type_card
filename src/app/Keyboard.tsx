import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ROWS, type KeyHint } from './keyboard-layout.ts'

interface Props {
  /** The key to press next, when the answer is on screen. */
  next: KeyHint | null
  /** Goes up each time a key is blocked, so the key just pressed can show it. */
  rejections: number
}

/** How long a key stays down on screen after it is let go, so a quick tap still shows. */
const HOLD_MS = 110

/**
 * A keyboard under the answer line that shows each key as it is pressed,
 * and the next key to press while the answer is on screen. It only watches
 * the keyboard; typing still goes to the answer line.
 */
export function Keyboard({ next, rejections }: Props) {
  const [down, setDown] = useState<ReadonlySet<string>>(new Set())
  const [wrong, setWrong] = useState<string | null>(null)
  const last = useRef<string | null>(null)
  const timers = useRef(new Map<string, number>())

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!event.code) return
      last.current = event.code
      window.clearTimeout(timers.current.get(event.code))
      setDown((current) => (current.has(event.code) ? current : new Set(current).add(event.code)))
    }
    const lift = (event: KeyboardEvent) => {
      const code = event.code
      timers.current.set(
        code,
        window.setTimeout(() => {
          setDown((current) => {
            if (!current.has(code)) return current
            const rest = new Set(current)
            rest.delete(code)
            return rest
          })
        }, HOLD_MS),
      )
    }
    // Keys let go while the window was elsewhere would stay down for ever.
    const clear = () => setDown(new Set())
    window.addEventListener('keydown', press, true)
    window.addEventListener('keyup', lift, true)
    window.addEventListener('blur', clear)
    const pending = timers.current
    return () => {
      window.removeEventListener('keydown', press, true)
      window.removeEventListener('keyup', lift, true)
      window.removeEventListener('blur', clear)
      for (const timer of pending.values()) window.clearTimeout(timer)
    }
  }, [])

  // A blocked key turns red for a moment.
  useEffect(() => {
    if (rejections === 0 || !last.current) return
    setWrong(last.current)
    const timer = window.setTimeout(() => setWrong(null), 260)
    return () => window.clearTimeout(timer)
  }, [rejections])

  const isNext = (code: string) =>
    next !== null && (code === next.code || (next.shift && (code === 'ShiftLeft' || code === 'ShiftRight')))

  return (
    <div className="keyboard" aria-hidden="true">
      {ROWS.map((row, index) => (
        <div key={index} className="keyboard-row" data-row={index}>
          {row.map((cap) => (
            <span
              key={cap.code}
              className="keycap"
              data-code={cap.code}
              data-down={down.has(cap.code) || (cap.code === 'ShiftLeft' && down.has('ShiftRight')) || undefined}
              data-next={isNext(cap.code) || undefined}
              data-wrong={wrong === cap.code || undefined}
              style={{ '--units': cap.width ?? 1 } as CSSProperties}
            >
              {cap.label}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}
