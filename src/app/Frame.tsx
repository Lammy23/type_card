import { useEffect, useRef, type ReactNode } from 'react'
import { canCompact, setCompact, useCompact } from './compact.ts'
import { setMuted, useMuted } from './sound.ts'

/** One line of the sidebar: Today, or a set. */
export interface NavRow {
  id: string
  name: string
  /** Items due today. Zero shows nothing. */
  due: number
  /** Items waiting to be checked before they are taught. Zero shows nothing. */
  check: number
}

/** Where the sidebar's first line leads. Every other line is a set, by its id. */
export const TODAY = 'today'

interface Props {
  vaultName: string
  vaultPath: string | null
  rows: readonly NavRow[]
  /** The line that is open: `TODAY` or a set's id. */
  open: string
  onOpen: (id: string) => void
  dueTotal: number
  /** New items learned today, and the most a day takes. */
  newDone: number
  newLimit: number
  /** Set when an attempt could not be written to the vault. */
  saveError: string | null
  onPalette: () => void
  onSettings: () => void
  /** Null in the browser preview, which has no vaults to switch between. */
  onSwitchVault: (() => void) | null
  /** Keys that act on what is open: Enter, and the letters that start a lesson and the like. True if the key was used. */
  onKey: (key: string) => boolean
  children: ReactNode
}

/**
 * The one frame every working screen sits in: the sets down the left, what is
 * open in the pane, and the standing facts along the bottom.
 *
 * The keyboard has two places to be. Outside the pane, Up and Down (or K and
 * J) walk the sidebar. Inside it they walk the pane's own controls, and
 * Escape steps back out to the sidebar.
 */
export function Frame(props: Props) {
  const { vaultName, vaultPath, rows, open, onOpen, dueTotal, newDone, newLimit, saveError } = props
  const { onPalette, onSettings, onSwitchVault, onKey, children } = props
  const muted = useMuted()
  const compact = useCompact()
  const navRef = useRef<HTMLElement>(null)
  const paneRef = useRef<HTMLDivElement>(null)
  const ids = [TODAY, ...rows.map((row) => row.id)]

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      // A dialog over the frame has the keyboard: the palette, Settings, a question being asked.
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      const chord = event.ctrlKey || event.metaKey
      if (chord && !event.altKey && (key === 'p' || key === 'k')) onPalette()
      else if (chord && !event.altKey && key === ',') onSettings()
      else if (chord || event.altKey) return
      else if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      else if (key === 'F2') setMuted(!muted)
      else if (key === 'F3' && canCompact) void setCompact(!compact)
      else if (key === ',') onSettings()
      else if (paneRef.current?.contains(document.activeElement)) {
        // Inside the pane the arrows belong to its controls. Escape steps back out.
        if (key !== 'Escape') return
        navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
      } else if (['ArrowDown', 'ArrowUp', 'j', 'k'].includes(key)) {
        // Held down, these repeat, the way a held arrow runs down a list of files.
        const step = key === 'ArrowDown' || key === 'j' ? 1 : -1
        const next = ids[Math.max(0, Math.min(ids.length - 1, ids.indexOf(open) + step))]
        if (next !== open) onOpen(next)
      } else if (event.repeat) return
      // A focused button answers Enter and Space itself.
      else if (event.target instanceof HTMLButtonElement && (key === 'Enter' || key === ' ')) return
      else if (!onKey(key)) return
      event.preventDefault()
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  })

  // Keep the open line in view, and keep the focus on it when the focus was in the sidebar.
  useEffect(() => {
    const current = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!current) return
    current.scrollIntoView({ block: 'nearest' })
    if (navRef.current?.contains(document.activeElement)) current.focus()
  }, [open])

  const row = (id: string, name: string, due: number, check: number) => (
    <button key={id} type="button" className="navrow" aria-current={open === id ? 'page' : undefined} onClick={() => onOpen(id)}>
      <span className="navrow-name">{name}</span>
      {check > 0 ? <span className="navrow-count" data-kind="check">check</span> : due > 0 && <span className="navrow-count" data-kind="due">{due}</span>}
    </button>
  )

  return (
    <div className="frame">
      <aside className="side">
        <button type="button" className="side-vault" title={vaultPath ?? undefined} disabled={!onSwitchVault} onClick={onSwitchVault ?? undefined}>
          <span className="navrow-name">{vaultName}</span>
          {onSwitchVault && <span className="navrow-count">Switch</span>}
        </button>
        <button type="button" className="side-find" onClick={onPalette}>
          <span>Go to or run</span>
          <span className="keyhint">Ctrl+P</span>
        </button>
        <nav ref={navRef} aria-label="Sets">
          {row(TODAY, 'Today', dueTotal, 0)}
          <p className="eyebrow">Sets</p>
          {rows.map((set) => row(set.id, set.name, set.due, set.check))}
        </nav>
        <div className="side-foot">
          <button type="button" className="navrow" onClick={onSettings}>
            <span className="navrow-name">Settings</span>
            <span className="navrow-count">Ctrl+,</span>
          </button>
        </div>
      </aside>

      <div className="pane" ref={paneRef}>
        {/* In a window too narrow for the sidebar, this is the way to everything else. */}
        <button type="button" className="pane-find" onClick={onPalette}>
          <span>Go to or run</span>
          <span className="keyhint">Ctrl+P</span>
        </button>
        {children}
      </div>

      <footer className="status">
        <span title={vaultPath ?? undefined}>{vaultName}</span>
        <span>{dueTotal} due</span>
        <span>
          {newDone} of {newLimit} new today
        </span>
        {saveError && (
          <span className="status-problem" role="alert">
            Progress could not be saved: {saveError}
          </span>
        )}
        <span className="status-gap" />
        <button type="button" aria-pressed={!muted} onClick={() => setMuted(!muted)}>
          Sound {muted ? 'off' : 'on'}
        </button>
        {canCompact && (
          <button type="button" aria-pressed={compact} onClick={() => void setCompact(!compact)}>
            {compact ? 'Full window' : 'Compact window'}
          </button>
        )}
      </footer>
    </div>
  )
}
