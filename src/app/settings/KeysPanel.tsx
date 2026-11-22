import { useEffect, useRef } from 'react'
import { shortcuts } from '../../settings.ts'
import { chordOf, describe, HELP_CHORDS, QUIT_CHORD, SHORTCUTS, SIDEBAR_CHORD, type ShortcutId } from '../../shortcuts.ts'
import { canCompact } from '../shell/compact.ts'
import { canZoom } from '../shell/zoom.ts'
import { useSettings } from './SettingsScreen.tsx'
import { Button } from '../../kit/ui/button.tsx'

/** A part of the app with keys of its own. */
type Place = 'frame' | 'set' | 'play' | 'summary' | 'edit' | 'panel'

interface Row {
  /** The keys that do it. Each inner list is one way, shown as key caps side by side; the ways are joined by "or". */
  keys: readonly (readonly string[])[]
  does: string
  /** A key the person can move, in Settings under Shortcuts. */
  own?: boolean
}

interface Section {
  /** Null for the keys that work wherever you are. */
  place: Place | null
  title: string
  rows: readonly Row[]
}

/** The reassignable shortcuts that work in one place, on the keys they have now. */
function ownRows(where: string, keys: Record<ShortcutId, string>): Row[] {
  return SHORTCUTS.filter((shortcut) => shortcut.where.split(', ').includes(where)).map((shortcut) => ({
    keys: [[describe(keys[shortcut.id])]],
    does: shortcut.label,
    own: true,
  }))
}

const STEP: Row['keys'] = [
  ['↑', '↓'],
  ['J', 'K'],
]

/** Every key the app answers to, by where it works. */
export function keySections(keys: Record<ShortcutId, string>): Section[] {
  return [
    {
      place: null,
      title: 'Everywhere',
      rows: [
        { keys: [['F1'], ['Ctrl+/']], does: 'This list' },
        { keys: [['F2']], does: 'Sound on or off' },
        ...(canCompact ? [{ keys: [['F3']], does: 'Compact window, kept above the others' }] : []),
        ...(canZoom
          ? [
              { keys: [['Ctrl+='], ['Ctrl+-']], does: 'Zoom in or out: the whole app larger or smaller' },
              { keys: [['Ctrl+0']], does: 'Zoom back to 100%' },
            ]
          : []),
        { keys: [['Esc']], does: 'Close a panel, or step back' },
      ],
    },
    {
      place: 'frame',
      title: 'Today and sets',
      rows: [
        { keys: [['Ctrl+P'], ['Ctrl+K']], does: 'Go to a set, or run an action by name' },
        { keys: [['Ctrl+,']], does: 'Settings' },
        { keys: [[SIDEBAR_CHORD]], does: 'Show or hide the sidebar' },
        { keys: STEP, does: 'In the sidebar, the set above or below. In the pane, the control above or below' },
        { keys: [['→'], ['Enter']], does: 'From the sidebar into the pane, onto the next thing to do' },
        { keys: [['Esc']], does: 'From the pane back to the sidebar' },
        { keys: [['/']], does: 'Back to Today, at the top of the sidebar, from wherever you are' },
        { keys: [['Shift+F10'], ['Menu']], does: 'On a set or a folder in the sidebar, its menu: export, rename, move to a folder, reset progress, delete, or import. A right-click opens it too' },
        { keys: [['←', '→']], does: 'In the sidebar, fold a folder or open it out. ← on a set in a folder goes up to the folder' },
        { keys: [['R']], does: 'Review everything due' },
        { keys: [['?']], does: 'This list' },
      ],
    },
    {
      place: 'set',
      title: 'A set',
      rows: [
        { keys: [['L']], does: 'Learn new items, or resume a lesson' },
        { keys: [['P']], does: 'Pre-test' },
        { keys: [['S']], does: 'Speedrun' },
        { keys: [['G']], does: 'Mastery' },
        { keys: [['C']], does: 'Check, when items are waiting' },
        { keys: [['1', '2', '3', '…']], does: 'The tabs, in order' },
        { keys: [['←', '→', '↑', '↓']], does: 'Walk the grid of items, once it has the focus' },
        ...ownRows('Mastery', keys).map((row) => ({ ...row, does: 'Edit the question in focus' })),
      ],
    },
    {
      place: 'play',
      title: 'In a session',
      rows: [
        { keys: [['Enter']], does: 'Check the answer, or pass when you do not know it' },
        ...ownRows('Play', keys),
        { keys: [['Esc']], does: 'Leave. A lesson is kept, to resume later' },
        { keys: [[QUIT_CHORD]], does: 'Quit. A lesson is dropped, and the next one starts afresh' },
      ],
    },
    {
      place: 'summary',
      title: 'After a session',
      rows: [
        { keys: [['Enter']], does: 'The filled button' },
        { keys: [['N']], does: 'The second button, such as Run again' },
        { keys: STEP, does: 'Step through the buttons' },
        { keys: [['Esc']], does: 'Done' },
      ],
    },
    {
      place: 'edit',
      title: 'Editing a question',
      rows: [
        { keys: [['Ctrl+S']], does: 'Save' },
        { keys: [['↑', '↓']], does: 'The field above or below' },
        { keys: [['Esc']], does: 'Leave, asking first if something changed' },
      ],
    },
    {
      place: 'panel',
      title: 'Go to or run, and Settings',
      rows: [
        { keys: STEP, does: 'The line above or below. In Go to or run, the arrows only' },
        { keys: [['Enter']], does: 'In Go to or run, run the chosen line' },
        { keys: [['→'], ['Enter']], does: 'In Settings, from the sections into the one that is open' },
        { keys: [['Ctrl+F']], does: 'In Settings, search them. ↑ from the first section gets there too' },
        { keys: [['Enter']], does: 'In the search, into the first setting found. ↓ goes to the sections, Esc empties it' },
        { keys: [['←', '→']], does: 'In a section of Settings, flip a switch or move a slider' },
        { keys: [['Esc']], does: 'In a section of Settings, back to the sections. Otherwise, close' },
      ],
    },
  ]
}

/** Where the person is, read off what is on screen, so that place's keys can be listed first. */
function placeNow(): Place | null {
  // Opened from the palette, the place is the one behind it: the palette is on its way out.
  if (document.querySelector('dialog.settings[open]')) return 'panel'
  const screen = document.querySelector('main.screen')
  if (!screen) return null
  if (screen.classList.contains('edit')) return 'edit'
  if (screen.classList.contains('play')) return screen.querySelector('.summary') ? 'summary' : 'play'
  if (screen.classList.contains('set-pane')) return 'set'
  if (screen.classList.contains('today-pane')) return 'frame'
  return null
}

/**
 * Every key, in a panel that opens over whatever is on screen: the frame, a
 * session, the edit page, Settings. The keys of the place it was opened from
 * come first.
 */
export function KeysPanel({ onClose }: { onClose: () => void }) {
  useSettings()
  const ref = useRef<HTMLDialogElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  // Read once, before this panel is itself the thing on screen.
  const here = useRef<Place | null | undefined>(undefined)
  if (here.current === undefined) here.current = placeNow()

  useEffect(() => {
    const dialog = ref.current
    const before = document.activeElement
    if (dialog && !dialog.open) dialog.showModal()
    // The list has the focus, so the arrows and Page Down scroll it.
    bodyRef.current?.focus()
    return () => {
      dialog?.close()
      // Back to where the keyboard was: the line of the sidebar, the control in the pane, the answer.
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  }, [])

  const place = here.current
  // This place's keys, then the ones that work everywhere, then the rest.
  // A set is in the frame, so the frame's keys come straight after its own.
  const rank = (section: Section) => (section.place === null ? 2 : section.place === place ? 0 : place === 'set' && section.place === 'frame' ? 1 : 3)
  const sections = keySections(shortcuts()).sort((a, b) => rank(a) - rank(b))

  return (
    <dialog
      ref={ref}
      className="keys"
      aria-labelledby="keys-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        // A click on the dimmed window around the panel closes it.
        if (event.target === ref.current) onClose()
      }}
      onKeyDown={(event) => {
        const chord = chordOf(event.nativeEvent)
        if (event.key === 'Escape' || event.key === '?' || (chord && HELP_CHORDS.includes(chord))) {
          event.preventDefault()
          onClose()
        } else if (!event.ctrlKey && !event.altKey && !event.metaKey && (event.key === 'j' || event.key === 'k')) {
          bodyRef.current?.scrollBy({ top: event.key === 'j' ? 80 : -80 })
        }
        // What is behind has its own keys. None of them should reach it while this is open.
        event.stopPropagation()
      }}
    >
      <header className="keys-head">
        <h2 id="keys-title">Keys</h2>
        <Button variant="quiet" onClick={onClose}>
          Esc
        </Button>
      </header>
      <div className="keys-body" ref={bodyRef} tabIndex={-1}>
        {/* The columns are on a box of their own, as tall as it needs to be, so the list scrolls down and never sideways. */}
        <div className="keys-columns">
          {sections.map((section) => (
            <section key={section.title} className="keys-group">
              <h3 className="eyebrow">
                {section.title}
                {section.place !== null && section.place === place && <span className="keys-here">where you are</span>}
              </h3>
              <dl>
                {section.rows.map((row) => (
                  <div key={`${row.keys.flat().join(' ')} ${row.does}`}>
                    <dt>
                      {row.keys.map((way, index) => (
                        <span key={way.join(' ')} className="keys-way">
                          {index > 0 && <span className="keys-or">or</span>}
                          {way.map((cap) => (
                            <kbd key={cap} data-own={row.own || undefined}>
                              {cap}
                            </kbd>
                          ))}
                        </span>
                      ))}
                    </dt>
                    <dd>{row.does}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
      <footer className="keys-foot">
        <kbd data-own>Key</kbd> can be moved to another key in Settings, under Shortcuts
      </footer>
    </dialog>
  )
}
