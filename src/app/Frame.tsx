import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { getSettings, SIDEBAR_WIDTH, updateSettings } from '../settings.ts'
import { canCompact, setCompact, useCompact } from './compact.ts'
import { menuPoint, type MenuPoint } from './ContextMenu.tsx'
import { firstControl } from './keys.ts'
import { useSettings } from './SettingsScreen.tsx'
import { setMuted, useMuted } from './sound.ts'
import { WindowBar, Wordmark } from './WindowBar.tsx'
import { resetZoom } from './zoom.ts'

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
  /** Open the list of every key. */
  onKeys: () => void
  /** Null in the browser preview, which has no vaults to switch between. */
  onSwitchVault: (() => void) | null
  /** Keys that act on what is open: Enter, and the letters that start a lesson and the like. True if the key was used. */
  onKey: (key: string) => boolean
  /**
   * The program's own right-click menu in the sidebar: for a set's line, with
   * the set's id, or for the rest of the list, with null. The menu key and
   * Shift+F10 open it on the line that has the focus.
   */
  onMenu?: (id: string | null, at: MenuPoint) => void
  children: ReactNode
}

/** Show the sidebar, or put it away. Its width is kept for when it comes back. */
export function toggleSidebar(): void {
  updateSettings({ sidebarOpen: !getSettings().sidebarOpen })
}

/**
 * Whether Enter on this would press a button of its own: any button but the
 * line of the sidebar that is already open, which has nothing left to do.
 */
function pressesAnother(target: EventTarget | null): boolean {
  return target instanceof HTMLButtonElement && target.getAttribute('aria-current') !== 'page'
}

const clampWidth = (width: number) => Math.round(Math.max(SIDEBAR_WIDTH.min, Math.min(SIDEBAR_WIDTH.max, width)))

/**
 * The one frame every working screen sits in: the window's bar along the top,
 * the sets down the left, what is open in the pane, and the standing facts
 * along the bottom. Only the pane scrolls.
 *
 * The keyboard has two places to be. Outside the pane, Up and Down (or K and
 * J) walk the sidebar, and Right or Enter steps into the pane. Inside it they
 * walk the pane's own controls, and Escape steps back out to the sidebar.
 * From anywhere, `/` goes back to Today at the top of the sidebar, for when
 * it is no longer clear where the keyboard is.
 *
 * The sidebar is as wide as the person made it, by dragging its edge or with
 * the arrow keys on it, and can be put away altogether with Ctrl+B.
 */
export function Frame(props: Props) {
  const { vaultName, vaultPath, rows, open, onOpen, dueTotal, newDone, newLimit, saveError } = props
  const { onPalette, onSettings, onKeys, onSwitchVault, onKey, onMenu, children } = props
  const muted = useMuted()
  const compact = useCompact()
  const { sidebarOpen, sidebarWidth, zoom } = useSettings()
  const frameRef = useRef<HTMLDivElement>(null)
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
      else if (chord && !event.altKey && !event.shiftKey && key === 'b') toggleSidebar()
      else if (chord || event.altKey) return
      // In a field, keys are typing. Escape types nothing, so it still steps back out of the pane.
      else if ((event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) && key !== 'Escape') return
      else if (key === 'F2') setMuted(!muted)
      else if (key === 'F3' && canCompact) void setCompact(!compact)
      else if (key === ',') onSettings()
      else if (key === '?') onKeys()
      else if (key === '/') {
        // The way home: Today, with the focus on its line. The sidebar comes back if it was put away.
        if (!getSettings().sidebarOpen) updateSettings({ sidebarOpen: true })
        if (open !== TODAY) onOpen(TODAY)
        // Once the sidebar is on screen again. Today is its first line.
        requestAnimationFrame(() => navRef.current?.querySelector<HTMLElement>('.navrow')?.focus())
      } else if (paneRef.current?.contains(document.activeElement)) {
        // Inside the pane the arrows belong to its controls. Escape steps back out.
        if (key !== 'Escape') return
        navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
      } else if (key === 'ArrowRight' || (key === 'Enter' && !pressesAnother(event.target))) {
        // Right and Enter step into the pane, as Escape steps back out of it.
        // It lands on the first thing there, which is the next thing to do.
        if (event.repeat) return
        const first = firstControl(paneRef.current)
        if (!first) return
        first.focus()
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

  const columns = (width: number) => `${width}px minmax(0, 1fr)`

  /**
   * Dragging the sidebar's edge. The width goes straight onto the frame while
   * the pointer moves, with nothing drawn again by React, and is kept when the
   * button comes up.
   */
  const onEdgeDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const frame = frameRef.current
    if (event.button !== 0 || !frame) return
    event.preventDefault()
    const edge = event.currentTarget
    const pointer = event.pointerId
    const from = event.clientX
    let width = sidebarWidth
    edge.setPointerCapture(pointer)
    frame.dataset.resizing = ''
    const move = (moved: PointerEvent) => {
      // One pointer drags. A second finger is not a second opinion.
      if (moved.pointerId !== pointer) return
      width = clampWidth(sidebarWidth + moved.clientX - from)
      frame.style.gridTemplateColumns = columns(width)
    }
    const end = (ended: PointerEvent) => {
      if (ended.pointerId !== pointer) return
      edge.removeEventListener('pointermove', move)
      edge.removeEventListener('pointerup', end)
      edge.removeEventListener('pointercancel', end)
      delete frame.dataset.resizing
      updateSettings({ sidebarWidth: width })
    }
    edge.addEventListener('pointermove', move)
    edge.addEventListener('pointerup', end)
    edge.addEventListener('pointercancel', end)
  }

  /** The same from the keyboard, with the focus on the edge. */
  const onEdgeKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16
    let width: number | null = null
    if (event.key === 'ArrowLeft') width = sidebarWidth - step
    else if (event.key === 'ArrowRight') width = sidebarWidth + step
    else if (event.key === 'Home') width = SIDEBAR_WIDTH.min
    else if (event.key === 'End') width = SIDEBAR_WIDTH.max
    else if (event.key === 'Enter') width = SIDEBAR_WIDTH.usual
    if (width === null) return
    // The frame has its own use for the arrows. On the edge they are the edge's.
    event.preventDefault()
    updateSettings({ sidebarWidth: clampWidth(width) })
  }

  const row = (id: string, name: string, due: number, check: number) => (
    <button
      key={id}
      type="button"
      className="navrow"
      aria-current={open === id ? 'page' : undefined}
      onClick={() => onOpen(id)}
      onContextMenu={
        onMenu
          ? (event) => {
              event.preventDefault()
              event.stopPropagation()
              onMenu(id === TODAY ? null : id, menuPoint(event))
            }
          : undefined
      }
    >
      <span className="navrow-name">{name}</span>
      {check > 0 ? <span className="navrow-count" data-kind="check">check</span> : due > 0 && <span className="navrow-count" data-kind="due">{due}</span>}
    </button>
  )

  return (
    <div className="frame" ref={frameRef} data-side={sidebarOpen ? 'open' : 'closed'} style={sidebarOpen ? { gridTemplateColumns: columns(sidebarWidth) } : undefined}>
      <WindowBar>
        <div className="titlebar-start" data-tauri-drag-region>
          <button type="button" className="icon-btn" aria-label={sidebarOpen ? 'Hide the sidebar' : 'Show the sidebar'} aria-pressed={sidebarOpen} title="Ctrl+B" onClick={toggleSidebar}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.5 3.5h11v9h-11zM6.5 3.5v9" stroke="currentColor" fill="none" />
            </svg>
          </button>
          <Wordmark />
        </div>
        <button type="button" className="command" onClick={onPalette}>
          <span>Go to or run</span>
          <span className="keyhint">Ctrl+P</span>
        </button>
      </WindowBar>

      <aside className="side">
        <button type="button" className="side-vault" title={vaultPath ?? undefined} disabled={!onSwitchVault} onClick={onSwitchVault ?? undefined}>
          <span className="navrow-name">{vaultName}</span>
          {onSwitchVault && <span className="navrow-count">Switch</span>}
        </button>
        <nav
          ref={navRef}
          aria-label="Sets"
          onContextMenu={
            onMenu
              ? (event) => {
                  event.preventDefault()
                  onMenu(null, { x: event.clientX, y: event.clientY })
                }
              : undefined
          }
        >
          {row(TODAY, 'Today', dueTotal, 0)}
          <p className="eyebrow">Sets</p>
          {rows.map((set) => row(set.id, set.name, set.due, set.check))}
        </nav>
        <div className="side-foot">
          <button type="button" className="navrow" onClick={onKeys}>
            <span className="navrow-name">Keys</span>
            <span className="navrow-count">F1</span>
          </button>
          <button type="button" className="navrow" onClick={onSettings}>
            <span className="navrow-name">Settings</span>
            <span className="navrow-count">Ctrl+,</span>
          </button>
        </div>
        <div
          className="side-edge"
          role="separator"
          aria-orientation="vertical"
          aria-label="Sidebar width"
          aria-valuemin={SIDEBAR_WIDTH.min}
          aria-valuemax={SIDEBAR_WIDTH.max}
          aria-valuenow={sidebarWidth}
          tabIndex={0}
          title="Drag to resize. Double-click to reset."
          onPointerDown={onEdgeDown}
          onDoubleClick={() => updateSettings({ sidebarWidth: SIDEBAR_WIDTH.usual })}
          onKeyDown={onEdgeKey}
        />
      </aside>

      <div className="pane" ref={paneRef}>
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
        {/* Shown only while the app is zoomed, as a reminder of why it looks larger, and the way back. */}
        {zoom !== 100 && (
          <button type="button" title="Back to 100% (Ctrl+0)" onClick={resetZoom}>
            Zoom {zoom}%
          </button>
        )}
        <button type="button" aria-pressed={!muted} onClick={() => setMuted(!muted)}>
          Sound {muted ? 'off' : 'on'}
        </button>
        {canCompact && (
          <button type="button" aria-pressed={compact} onClick={() => void setCompact(!compact)}>
            {compact ? 'Full window' : 'Compact window'}
          </button>
        )}
        {/* The maker's mark, small and in a corner, as on everything else of theirs. */}
        <span className="mark" translate="no" title="Made by Lammy 10K">
          10K
        </span>
      </footer>
    </div>
  )
}
