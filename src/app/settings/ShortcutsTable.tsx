import { useEffect, useState } from 'react'
import { getSettings, shortcuts, updateSettings } from '../../settings.ts'
import { chordOf, describe, problemWith, SHORTCUTS, type ShortcutId } from '../../shortcuts.ts'
import { useSettings } from './SettingsScreen.tsx'
import { Button } from '../../kit/ui/button.tsx'

/**
 * Every shortcut that can be reassigned, with the key it is on now. Change
 * waits for the next key press and takes it, unless it is already in use or
 * would type into answers. Escape gives up.
 *
 * `only` keeps the rows of those shortcuts and no others: a search in
 * Settings shows the ones it found.
 */
export function ShortcutsTable({ only }: { only?: readonly ShortcutId[] } = {}) {
  useSettings()
  const keys = shortcuts()
  const [listening, setListening] = useState<ShortcutId | null>(null)
  const [problem, setProblem] = useState<{ id: ShortcutId; text: string } | null>(null)

  useEffect(() => {
    if (!listening) return
    const onKey = (event: KeyboardEvent) => {
      // While listening, this key is the answer. Nothing else on the screen hears it.
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        setListening(null)
        return
      }
      const chord = chordOf(event)
      if (!chord) return
      const why = problemWith(chord, listening, keys)
      if (why) {
        setProblem({ id: listening, text: why })
        return
      }
      setProblem(null)
      setListening(null)
      updateSettings({ shortcuts: { ...getSettings().shortcuts, [listening]: chord } })
      document.getElementById(`shortcut-${listening}`)?.focus()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [listening, keys])

  const reset = (id: ShortcutId) => {
    const rest = { ...getSettings().shortcuts }
    delete rest[id]
    updateSettings({ shortcuts: rest })
    setProblem(null)
  }

  return (
    <div className="scroll">
      <table className="shortcuts">
        <thead>
          <tr>
            <th scope="col">Action</th>
            <th scope="col">Where</th>
            <th scope="col">Key</th>
            <th scope="col">
              <span className="visually-hidden">Change</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {SHORTCUTS.filter((shortcut) => !only || only.includes(shortcut.id)).map((shortcut) => {
            const chord = keys[shortcut.id]
            const changed = chord !== shortcut.fallback
            const isListening = listening === shortcut.id
            return (
              <tr key={shortcut.id}>
                <th scope="row">
                  <span className="shortcut-label">{shortcut.label}</span>
                  <span className="shortcut-about">{shortcut.about}</span>
                  {problem?.id === shortcut.id && (
                    <span className="shortcut-problem" role="alert">
                      {problem.text}
                    </span>
                  )}
                </th>
                <td className="shortcut-where">{shortcut.where}</td>
                <td>
                  <kbd className="shortcut-key">{isListening ? 'Press a key…' : describe(chord)}</kbd>
                </td>
                <td>
                  <span className="shortcut-actions">
                    <Button
                      id={`shortcut-${shortcut.id}`}
                     
                      
                      aria-pressed={isListening}
                      onClick={() => {
                        setProblem(null)
                        setListening(isListening ? null : shortcut.id)
                      }}
                    >
                      {isListening ? 'Cancel' : 'Change'}
                    </Button>
                    {changed && (
                      <Button variant="quiet" onClick={() => reset(shortcut.id)}>
                        Reset to {describe(shortcut.fallback)}
                      </Button>
                    )}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
