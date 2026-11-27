// From the Lammy 10K kit. Change it there, not here.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'
import { Input } from './ui/input.tsx'
import { firstControl, isTyping, markResting } from './arrow-nav.ts'
import { searchSettings, type Findable, type FindableSection } from './settings-search.ts'
import './settings-panel.css'

/** One setting: the words the search reads, and the row that is drawn. */
export interface SettingEntry extends Findable {
  node: ReactNode
}

export interface SettingSection<E extends SettingEntry = SettingEntry> extends FindableSection<E> {
  /** Draws the section's settings, or those of them a search found, where they are one control. */
  draw?: (entries: E[]) => ReactNode
}

interface SettingsPanelProps<E extends SettingEntry = SettingEntry> {
  /** The sections in the order the list shows them. */
  sections: readonly SettingSection<E>[]
  onExit: () => void
  /** The panel's name. */
  title?: string
  /** The section open at first. The first section, if not named. */
  initialSection?: string
  /** The section in the list that holds what a search found, while there is one. */
  resultsTitle?: string
  searchPlaceholder?: string
  searchLabel?: string
  /** The hint on the search while it is empty, naming its key. */
  searchHint?: string
  /** The line shown when a search found nothing. */
  noneFound?: (query: string) => ReactNode
}

/**
 * Every choice about how the program behaves, in a panel over the frame with a
 * section for each kind of thing. Each choice takes effect at once.
 *
 * Every setting can be found by a search at the top, by a word in its name,
 * in the line under it, in its other words or in its section's name. What is
 * found is shown as itself, grouped by section, so it can be changed there.
 */
export function SettingsPanel<E extends SettingEntry>({
  sections,
  onExit,
  title = 'Settings',
  initialSection,
  resultsTitle = 'Results',
  searchPlaceholder = 'Search',
  searchLabel = 'Search settings',
  searchHint = 'Ctrl+F',
  noneFound = (query) => (
    <p className="settings-none" role="status">
      No setting has “{query.trim()}” in it.
    </p>
  ),
}: SettingsPanelProps<E>) {
  const first = initialSection ?? sections[0]?.id ?? ''
  const navRef = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(first)
  const [query, setQuery] = useState('')
  // The section that was open before a search, to go back to when it is emptied.
  const beforeSearch = useRef(first)
  const results = 'results'

  // While there is a search, what it found is a section of its own, at the top of the list.
  const found = searchSettings<E, SettingSection<E>>(sections, query)
  const searching = query.trim() !== ''
  const foundCount = found.reduce((sum, group) => sum + group.entries.length, 0)
  const listed: { id: string; title: string }[] = searching ? [{ id: results, title: resultsTitle }, ...sections] : [...sections]
  const showing = searching && open === results ? null : (sections.find((candidate) => candidate.id === open) ?? sections[0])
  const section = showing ?? { id: results, title: resultsTitle }
  const draw = (target: SettingSection<E>, entries: E[]) => (target.draw ? target.draw(entries) : entries.map((entry) => <Fragment key={entry.id}>{entry.node}</Fragment>))

  /** Type into the search. A search opens its results; emptying it goes back to the section that was open before. */
  const search = (text: string) => {
    if (text.trim() !== '') {
      if (open !== results) beforeSearch.current = open
      setOpen(results)
    } else if (open === results) setOpen(beforeSearch.current)
    setQuery(text)
  }

  /** Put the focus in the search, with what is in it chosen, so typing starts afresh. */
  const toSearch = () => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }

  // Walking the sections with the keyboard keeps the focus on the one that is open.
  useEffect(() => {
    const current = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!current) return
    // Focus moves only if it was in the sections already; the open one is brought into view either way, when they are a strip.
    if (navRef.current?.contains(document.activeElement)) current.focus({ preventScroll: true })
    current.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [section.id])

  return (
    <Dialog
      initialFocus='[aria-current="page"]'
      onDismiss={onExit}
      onEscape={() => {
        if (document.activeElement === searchRef.current && query !== '') search('')
        else if (document.activeElement === searchRef.current) onExit()
        else if (bodyRef.current?.contains(document.activeElement)) navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
        else onExit()
      }}
      className="settings"
      aria-label={title}
      onKeyDown={(event) => {
        // The panel is walked as the frame is. Among the sections, Up and Down
        // (or K and J) open the one above or below, and Right or Enter steps
        // into it. Inside, the same keys walk its settings (see arrow-nav), and
        // Escape steps back out to the sections. Escape there closes the panel.
        // Ctrl+F, or Up from the first section, goes to the search above them.
        const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
        if ((event.ctrlKey || event.metaKey) && !event.altKey && key === 'f') {
          event.preventDefault()
          toSearch()
          return
        }
        // The search takes its own keys, and every letter is typed into it, once it is being typed in: reached with Tab or Up it is resting, and J and K step.
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || (event.target === searchRef.current && isTyping(event.target))) return
        if (bodyRef.current?.contains(document.activeElement)) {
          if (key !== 'Escape') return
          event.preventDefault()
          navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
          return
        }
        const step = key === 'ArrowDown' || key === 'j' ? 1 : key === 'ArrowUp' || key === 'k' ? -1 : 0
        if (step !== 0) {
          event.preventDefault()
          const at = listed.findIndex((candidate) => candidate.id === section.id)
          if (step < 0 && at <= 0 && navRef.current?.contains(document.activeElement)) {
            toSearch()
            markResting(searchRef.current)
            return
          }
          const next = listed[Math.max(0, Math.min(listed.length - 1, at + step))]
          // The focus goes to the sections if it was nowhere, so the next key has somewhere to start from.
          navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
          setOpen(next.id)
        } else if (key === 'ArrowRight' || (key === 'Enter' && !event.repeat)) {
          // Enter on a section that is not the open one opens it, as a click would.
          if (key === 'Enter' && event.target instanceof HTMLButtonElement && event.target.getAttribute('aria-current') !== 'page') return
          // A section with nothing to change, such as About, has nowhere to step into.
          const first = firstControl(bodyRef.current)
          if (!first) return
          event.preventDefault()
          first.focus()
        } else if (key === 'Escape') {
          event.preventDefault()
          onExit()
        }
      }}
    >
      <div className="settings-side">
        <search className="settings-search">
          <Input
            ref={searchRef}
            type="search"
            name="settings-search"
            autoComplete="off"
            spellCheck={false}
            placeholder={searchPlaceholder}
            aria-label={searchLabel}
            aria-keyshortcuts="Control+F"
            value={query}
            onChange={(event) => search(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                // Down to the sections, as Up from the first of them comes back here.
                event.preventDefault()
                navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
              } else if (event.key === 'Enter') {
                // Into the first setting found, ready to change.
                event.preventDefault()
                if (searching && open !== results) setOpen(results)
                requestAnimationFrame(() => firstControl(bodyRef.current)?.focus())
              } else if (event.key === 'Escape') {
                // Escape empties the search first. With nothing in it, it closes the panel, as it does from the sections.
                event.preventDefault()
                if (query !== '') search('')
                else onExit()
              }
            }}
          />
          {query === '' && (
            <span className="keyhint" aria-hidden="true">
              {searchHint}
            </span>
          )}
        </search>
        <nav className="settings-nav" ref={navRef} aria-label={`${title} sections`}>
          {listed.map((candidate) => {
            const count = candidate.id === results ? foundCount : (found.find((group) => group.section.id === candidate.id)?.entries.length ?? 0)
            return (
              <Button
                variant="chrome"
                key={candidate.id}
                type="button"
                className="navrow"
                aria-current={candidate.id === section.id ? 'page' : undefined}
                data-unmatched={(searching && candidate.id !== results && count === 0) || undefined}
                onClick={() => setOpen(candidate.id)}
              >
                <span className="navrow-name">{candidate.title}</span>
                {searching && count > 0 && <span className="navrow-count">{count}</span>}
              </Button>
            )
          })}
        </nav>
      </div>
      <section className="settings-body" data-arrow-nav="focus" ref={bodyRef} aria-labelledby="settings-title">
        <header className="settings-head">
          <h2 id="settings-title">{section.title}</h2>
          {/* For the mouse. The keyboard has the key it names, so the arrows pass it by. */}
          <Button variant="quiet" tabIndex={-1} aria-label={`Close ${title.toLowerCase()}`} onClick={onExit}>
            Esc
          </Button>
        </header>
        {showing
          ? draw(showing, [...showing.entries])
          : found.map((group) => (
              <div key={group.section.id} className="settings-found">
                <h3 className="settings-found-title">{group.section.title}</h3>
                {draw(group.section, group.entries)}
              </div>
            ))}
        {!showing && found.length === 0 && noneFound(query)}
      </section>
    </Dialog>
  )
}
