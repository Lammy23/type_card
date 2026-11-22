import { Input } from '../../kit/ui/input.tsx'
import { useState } from 'react'
import { Icon } from '../../kit/icons.tsx'
import { Button } from '../../kit/ui/button.tsx'

/**
 * A range with more values than this has a field to type the number into, as
 * well as the buttons. Stepping from 1 to 99 one press at a time is too far.
 */
const TYPE_ABOVE = 12

interface Props {
  value: number
  min: number
  max: number
  /** The id of the label that names the number. */
  labelledBy: string
  onChange: (value: number) => void
}

/**
 * A whole number with Fewer and More beside it. The buttons repeat while held
 * (see hold.ts). Where the range is long the number is a field as well: what
 * is typed is taken on Enter or on leaving the field, kept within the range,
 * and Escape puts back the number as it was.
 */
export function Stepper({ value, min, max, labelledBy, onChange }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const typeable = max - min + 1 > TYPE_ABOVE
  const digits = String(max).length

  const step = (by: number) => onChange(Math.max(min, Math.min(max, value + by)))

  /** Take what was typed. Nothing typed, or nothing changed, leaves the number as it was. */
  const commit = () => {
    if (draft === null) return
    setDraft(null)
    if (draft === '') return
    const typed = Math.max(min, Math.min(max, Number(draft)))
    if (typed !== value) onChange(typed)
  }

  return (
    <div className="stepper" role="group" aria-labelledby={labelledBy}>
      <Button size="square" data-repeat aria-label="Fewer" disabled={value <= min} onClick={() => step(-1)}>
        <Icon name="fewer" />
      </Button>
      {typeable ? (
        <Input
          type="text"
          inputMode="numeric"
          className="stepper-value stepper-field"
          style={{ ['--digits' as string]: digits }}
          aria-labelledby={labelledBy}
          autoComplete="off"
          spellCheck={false}
          data-escape-draft={draft !== null ? '' : undefined}
          value={draft ?? String(value)}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, '').slice(0, digits))}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
              event.currentTarget.select()
            } else if (event.key === 'Escape' && draft !== null) {
              // The first Escape takes back what was typed. The next one steps out, as anywhere else.
              event.preventDefault()
              event.stopPropagation()
              setDraft(null)
            }
          }}
        />
      ) : (
        <output className="stepper-value" aria-live="polite">
          {value}
        </output>
      )}
      <Button size="square" data-repeat aria-label="More" disabled={value >= max} onClick={() => step(1)}>
        <Icon name="more" />
      </Button>
    </div>
  )
}
