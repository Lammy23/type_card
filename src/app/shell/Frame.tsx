import { Fragment, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { getSettings, SIDEBAR_WIDTH, updateSettings } from '../../settings.ts'
import { canCompact, setCompact, useCompact } from './compact.ts'
import { menuPoint, type MenuPoint } from '../../lammy-kit/ContextMenu.tsx'
import { foldedGroups, groupId, groupOf, isFolded, keepFoldedGroups, sidebarOrder, sidebarTree } from '../sets/folders.ts'
import { firstControl, isEditing, markResting } from '../../lammy-kit/arrow-nav.ts'
import { Icon, IconButton } from '../../lammy-kit/icons.tsx'
import { useSettings } from '../settings/SettingsScreen.tsx'
import { setMuted, useMuted } from '../study/sound.ts'
import { Frame as KitFrame } from '../../lammy-kit/Frame.tsx'
import { Wordmark } from '../../lammy-kit/WindowBar.tsx'
import { isDesktop } from '../../vault/index.ts'
import { resetZoom } from './zoom.ts'
import { openReleasePage, useUpdate } from '../update.ts'
import { Button } from '../../lammy-kit/ui/button.tsx'
import * as DialogPrimitive from '@radix-ui/react-dialog'

/** One line of the sidebar: Today, or a set. */
export interface NavRow {
  id: string
  name: string
  /** Items due today. Zero shows nothing. */
  due: number
  /** Items waiting to be checked before they are taught. Zero shows nothing. */
  check: number
  /** The folder of the sidebar the set is kept in, if it is in one. */
  group?: string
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
  /** A set dragged onto a folder, or out of one onto the rest of the list (null). */
  onMoveToGroup?: (id: string, group: string | null) => void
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
  const { onPalette, onSettings, onKeys, onSwitchVault, onKey, onMenu, onMoveToGroup, children } = props
  const muted = useMuted()
  const { newer } = useUpdate()
  const compact = useCompact()
  const { sidebarOpen, sidebarWidth, zoom } = useSettings()
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 640px)').matches)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const toggleRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 640px)')
    const change = () => { setNarrow(media.matches); setDrawerOpen(false) }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  const shown = narrow ? drawerOpen : sidebarOpen
  const toggle = () => narrow ? setDrawerOpen((value) => !value) : toggleSidebar()
  const frameRef = useRef<HTMLDivElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const paneRef = useRef<HTMLDivElement>(null)
  // The sets in their folders. Which folders are folded is how this computer
  // shows the vault, kept here; which folder a set is in belongs to the vault.
  const tree = sidebarTree(rows, (id) => rows.find((row) => row.id === id)?.group)
  const foldKey = vaultPath ?? `preview:${vaultName}`
  const [folded, setFolded] = useState(() => foldedGroups(foldKey))
  const fold = (name: string, shut: boolean) =>
    setFolded((before) => {
      const next = new Set(before)
      if (shut) next.add(name)
      else next.delete(name)
      keepFoldedGroups(foldKey, next)
      return next
    })
  const ids = [TODAY, ...sidebarOrder(tree, folded, open)]
  // A set being dragged onto a folder: where the pointer is, and the folder under it ('' for none, undefined for nowhere to drop).
  const [drag, setDrag] = useState<{ name: string; x: number; y: number; over: string | undefined } | null>(null)
  const dragged = useRef(false)

  /**
   * Where the focus rests while sets are chosen: the open set's line in the
   * sidebar, or the frame itself when the sidebar is not on screen (the drawer
   * shut, or put away). Never opens the drawer. Enter then steps into the pane.
   */
  const focusSetSelection = () => {
    const current = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')
    if (current && current.offsetParent !== null && !current.closest('[inert]')) current.focus()
    else frameRef.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      // A dialog over the frame has the keyboard: the palette, Settings, a question being asked.
      if (event.defaultPrevented || document.querySelector('[data-modal-content]')) return
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      const chord = event.ctrlKey || event.metaKey
      if (chord && !event.altKey && (key === 'p' || key === 'k')) onPalette()
      else if (chord && !event.altKey && key === ',') onSettings()
      else if (chord && !event.altKey && !event.shiftKey && key === 'b') toggle()
      else if (chord || event.altKey) return
      // In a field, keys are typing. Escape types nothing, so it still steps back out of the pane.
      else if (isEditing(event.target) && key !== 'Escape') return
      else if (key === 'F2') setMuted(!muted)
      else if (key === 'F3' && canCompact) void setCompact(!compact)
      else if (key === ',') onSettings()
      else if (key === '?') onKeys()
      else if (key === '/') {
        // The way home: Today, with the focus on its line. The sidebar comes back if it was put away.
        if (narrow) setDrawerOpen(true)
        else if (!getSettings().sidebarOpen) updateSettings({ sidebarOpen: true })
        if (open !== TODAY) onOpen(TODAY)
        // Once the sidebar is on screen again. Today is its first line.
        requestAnimationFrame(() => navRef.current?.querySelector<HTMLElement>('.navrow')?.focus())
      } else if (paneRef.current?.contains(document.activeElement)) {
        // Inside the pane the arrows belong to its controls. Escape steps back out.
        if (key !== 'Escape') return
        focusSetSelection()
      } else if (key === 'ArrowLeft' || (key === 'ArrowRight' && folded.has(groupOf(open) ?? '') && !event.repeat)) {
        // On a folder, Left folds it and Right opens it out again. On a set in a folder, Left goes up to the folder.
        const group = groupOf(open)
        const parent = rows.find((row) => row.id === open)?.group
        if (group !== null) fold(group, key === 'ArrowLeft')
        else if (key === 'ArrowLeft' && parent) onOpen(groupId(parent))
        else return
      } else if (key === 'ArrowRight' || (key === 'Enter' && !pressesAnother(event.target))) {
        // Right and Enter step into the pane, as Escape steps back out of it.
        // It lands on the first thing there, which is the next thing to do.
        if (event.repeat) return
        const first = firstControl(paneRef.current)
        if (!first) return
        first.focus()
        markResting(first)
      } else if (['ArrowDown', 'ArrowUp', 'j', 'k'].includes(key)) {
        // Held down, these repeat, the way a held arrow runs down a list of files.
        const step = key === 'ArrowDown' || key === 'j' ? 1 : -1
        const next = ids[Math.max(0, Math.min(ids.length - 1, ids.indexOf(open) + step))]
        if (next !== open) {
          onOpen(next)
          if (!shown) setAnnouncement(next === TODAY ? 'Today' : groupOf(next) ?? rows.find((row) => row.id === next)?.name ?? '')
        }
        // The sets are being walked, so whatever had the focus (an edge button, with the drawer closed) lets go of it.
        if (!navRef.current?.contains(document.activeElement)) focusSetSelection()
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
      frame.style.setProperty('--side-w', `${width}px`)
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

  /**
   * Drag a set onto a folder to put it there, or onto the rest of the list to
   * take it out. It only starts once the pointer has moved a little, so a
   * click is still a click. The keyboard has Move to folder in the set's menu.
   */
  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>, id: string, name: string) => {
    if (!onMoveToGroup || event.button !== 0) return
    const from = { x: event.clientX, y: event.clientY }
    const pointer = event.pointerId
    let moving = false
    const dropAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]')?.dataset.drop
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointer) return
      if (!moving && Math.hypot(moved.clientX - from.x, moved.clientY - from.y) < 6) return
      moving = true
      setDrag({ name, x: moved.clientX, y: moved.clientY, over: dropAt(moved.clientX, moved.clientY) })
    }
    const end = (ended: PointerEvent) => {
      if (ended.pointerId !== pointer) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      if (!moving) return
      setDrag(null)
      // The click that ends a drag is not a click on the set.
      dragged.current = true
      window.setTimeout(() => (dragged.current = false))
      const over = ended.type === 'pointerup' ? dropAt(ended.clientX, ended.clientY) : undefined
      if (over !== undefined) onMoveToGroup(id, over === '' ? null : over)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  const row = (id: string, name: string, due: number, check: number) => (
    <Button variant="chrome"
      key={id}
      type="button"
      className="navrow"
      aria-current={open === id ? 'page' : undefined}
      data-focus-home={open === id ? '' : undefined}
      onPointerDown={id === TODAY ? undefined : (event) => startDrag(event, id, name)}
      onClick={() => {
        if (!dragged.current) { onOpen(id); if (narrow) setDrawerOpen(false) }
      }}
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
    </Button>
  )

  const groupRow = (group: { name: string; rows: NavRow[] }) => {
    const id = groupId(group.name)
    const shut = isFolded(group, folded, open)
    const due = group.rows.reduce((sum, row) => sum + row.due, 0)
    const check = group.rows.reduce((sum, row) => sum + row.check, 0)
    return (
      <Button variant="chrome"
        type="button"
        className="navrow navrow-group"
        aria-current={open === id ? 'page' : undefined}
        data-focus-home={open === id ? '' : undefined}
        aria-expanded={!shut}
        data-drop={group.name}
        data-over={drag?.over === group.name || undefined}
        onClick={() => {
          // The first click opens the folder, out of the way if it was folded. Another folds it or opens it out.
          if (open === id) fold(group.name, !shut)
          else {
            if (shut) fold(group.name, false)
            onOpen(id)
          }
        }}
        onContextMenu={
          onMenu
            ? (event) => {
                event.preventDefault()
                event.stopPropagation()
                onMenu(id, menuPoint(event))
              }
            : undefined
        }
      >
        <span className="navrow-fold">
          <Icon name={shut ? 'unfold' : 'fold'} size={12} />
        </span>
        <span className="navrow-name">{group.name}</span>
        {check > 0 ? <span className="navrow-count" data-kind="check">check</span> : due > 0 && <span className="navrow-count" data-kind="due">{due}</span>}
      </Button>
    )
  }

  const sidebar = (
      <aside className="side">
        <Button variant="chrome" type="button" className="side-vault" title={vaultPath ?? undefined} disabled={!onSwitchVault} onClick={onSwitchVault ?? undefined}>
          <span className="navrow-name">{vaultName}</span>
          {onSwitchVault && <span className="navrow-count">Switch</span>}
        </Button>
        <nav
          ref={navRef}
          aria-label="Sets"
          data-drop=""
          data-over={drag?.over === '' || undefined}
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
          {tree.groups.map((group) => (
            <Fragment key={groupId(group.name)}>
              {groupRow(group)}
              {!isFolded(group, folded, open) && (
                <div className="navgroup" role="group" aria-label={group.name} data-drop={group.name}>
                  {group.rows.map((set) => row(set.id, set.name, set.due, set.check))}
                </div>
              )}
            </Fragment>
          ))}
          {tree.loose.map((set) => row(set.id, set.name, set.due, set.check))}
        </nav>
        {drag && (
          <div className="drag-label" style={{ left: drag.x + 14, top: drag.y + 10 }} aria-hidden="true">
            {drag.name}
          </div>
        )}
        <div className="side-foot">
          <Button variant="chrome" type="button" className="navrow" onClick={onKeys}>
            <span className="navrow-name">Keys</span>
            <span className="navrow-count">F1</span>
          </Button>
          <Button variant="chrome" type="button" className="navrow" onClick={onSettings}>
            <span className="navrow-name">Settings</span>
            <span className="navrow-count">Ctrl+,</span>
          </Button>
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
  )

  return (
    <KitFrame
      ref={frameRef} tabIndex={-1} role="region" aria-label="Sets"
      data-side={shown ? 'open' : 'closed'} data-narrow={narrow || undefined} data-dragging={drag ? '' : undefined} style={narrow ? undefined : { '--side-w': `${sidebarWidth}px`, gridTemplateColumns: columns(sidebarOpen ? sidebarWidth : 0) } as CSSProperties}
      desktop={isDesktop}
      bar={
        <>
          <div ref={toggleRef} className="titlebar-start" data-tauri-drag-region>
            <Button variant="chrome" className="icon-btn" aria-label={shown ? 'Hide the sidebar' : 'Show the sidebar'} aria-pressed={shown} title="Ctrl+B" onClick={toggle}>
              <Icon name="sidebar" />
            </Button>
            <Wordmark name="Type Card" />
          </div>
          <Button variant="chrome" type="button" className="command" onClick={onPalette}>
            <span>Go to or run</span>
            <span className="keyhint">Ctrl+P</span>
          </Button>
          <IconButton icon="settings" label="Settings" keys="Ctrl+," className="icon-btn titlebar-settings" onClick={onSettings} />
        </>
      }
      status={
        <>
          <span title={vaultPath ?? undefined}>{vaultName}</span>
          <span>{dueTotal} due</span>
          <span className="status-daily">
            {newDone} of {newLimit} new today
          </span>
          {saveError && (
            <span className="status-problem" role="alert">
              Progress could not be saved: {saveError}
            </span>
          )}
          {newer && (
            <Button variant="chrome" type="button" className="status-newer" title="Open its page in your browser" onClick={() => openReleasePage(newer)}>
              <span className="status-newer-word">Version </span>
              {newer} is out
            </Button>
          )}
          {/* Shown only while the app is zoomed, as a reminder of why it looks larger, and the way back. */}
          {zoom !== 100 && (
            <Button variant="chrome" type="button" title="Back to 100% (Ctrl+0)" onClick={resetZoom}>
              Zoom {zoom}%
            </Button>
          )}
          <Button variant="chrome" type="button" aria-pressed={!muted} onClick={() => setMuted(!muted)}>
            Sound {muted ? 'off' : 'on'}
          </Button>
          {canCompact && (
            <Button variant="chrome" type="button" aria-pressed={compact} onClick={() => void setCompact(!compact)}>
              Compact
            </Button>
          )}
        </>
      }
    >
      <span className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{announcement}</span>
      {narrow ? (
        <DialogPrimitive.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="dialog-overlay drawer-overlay" />
            <DialogPrimitive.Content className="drawer" data-modal-content="" aria-modal="true" aria-describedby={undefined}
              onPointerDownOutside={(event) => { if (toggleRef.current?.contains(event.target as Node)) event.preventDefault() }}
              onFocusOutside={(event) => { if (toggleRef.current?.contains(event.target as Node)) event.preventDefault() }}
              onCloseAutoFocus={(event) => { event.preventDefault(); toggleRef.current?.querySelector<HTMLButtonElement>('button')?.focus() }}>
              <DialogPrimitive.Title className="drawer-title">Sets</DialogPrimitive.Title>
              {sidebar}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      ) : sidebar}

      <div className="pane" ref={paneRef}>
        {children}
      </div>
    </KitFrame>
  )
}
