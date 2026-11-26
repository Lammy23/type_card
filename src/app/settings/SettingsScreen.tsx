import { Dialog } from '../../lammy-kit/ui/dialog.tsx'
import { Slider } from '../../lammy-kit/ui/slider.tsx'
import { Input } from '../../lammy-kit/ui/input.tsx'
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { IMAGE_SIZES, MODEL_SIZES, NEW_PER_DAY_RANGE, STREAK_CLIMB, SWAY_SPEEDS, TEXT_SIZES, ZOOM_LEVELS, getSettings, isBrandLook, onSettingsChange, resetLook, shortcuts, updateSettings, type Settings } from '../../settings.ts'
import { describe, SHORTCUTS, type ShortcutId } from '../../shortcuts.ts'
import { searchSettings, type Findable } from './settings-search.ts'
import { SPELLING_RULES } from '../../core/answers/spelling.ts'
import { NEW_PER_DAY } from '../../core/study/today.ts'
import type { Deck } from '../../core/sets/types.ts'
import { colorsOf, FONT_THEMES, themeOf, THEMES } from '../../theme.ts'
import { BusyButton } from '../../lammy-kit/BusyButton.tsx'
import { canCompact, setCompact, useCompact } from '../shell/compact.ts'
import { firstControl, isTyping, markResting } from '../shell/keys.ts'
import { PromptView } from '../study/PromptView.tsx'
import { ShortcutsTable } from './ShortcutsTable.tsx'
import { Stepper } from '../../lammy-kit/Stepper.tsx'
import { canZoom } from '../shell/zoom.ts'
import { play } from '../study/sound.ts'
import { isDesktop } from '../../vault/index.ts'
import { bundledNode } from '../../vault/tauri.ts'
import { Switch as UiSwitch } from '../../lammy-kit/ui/switch.tsx'
import { Button } from '../../lammy-kit/ui/button.tsx'

/** The settings, kept up to date wherever they are shown. */
export function useSettings(): Settings {
  return useSyncExternalStore(onSettingsChange, getSettings)
}

interface Props {
  /** The vault's sets. One with a 3D scene is borrowed to show the sway as it is set. */
  decks: readonly Deck[]
  /** Whether the open vault has the files that explain it to an agent, where the vault is, and how to add them. Null where there is no folder. */
  agentKit: { state: 'present' | 'absent'; path: string; onAdd: () => Promise<void> } | null
  onExit: () => void
}

/** One setting: the words the search reads, and the row that is drawn. */
interface Entry extends Findable {
  node: ReactNode
  /** For a row of the shortcuts table, which is drawn whole by the table. */
  shortcut?: ShortcutId
}

interface Section {
  id: string
  title: string
  entries: Entry[]
  /** Draws the section's settings, or those of them a search found, where they are one control. */
  draw?: (entries: Entry[]) => ReactNode
}

/** The section in the list that holds what a search found, while there is one. */
const RESULTS = 'results'

/**
 * Every choice about how the app behaves, in a panel over the frame with a
 * section for each kind of thing. Each choice takes effect at once.
 *
 * Every setting can be found by a search at the top, by a word in its name,
 * in the line under it, in its other words or in its section's name. What is
 * found is shown as itself, grouped by section, so it can be changed there.
 * Each setting is made through `range`, `toggle` or `custom`, which is what
 * puts it in the search: there is no second list to keep up to date.
 */
export function SettingsScreen({ decks, agentKit, onExit }: Props) {
  const settings = useSettings()
  const compact = useCompact()
  const navRef = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState('typing')
  const [query, setQuery] = useState('')
  // The section that was open before a search, to go back to when it is emptied.
  const beforeSearch = useRef('typing')
  const [copied, setCopied] = useState(false)
  // The Node the installer carries, so the server starts on a computer without Node of its own.
  const [node, setNode] = useState<string | null>(null)
  useEffect(() => {
    if (isDesktop) void bundledNode().then(setNode, () => setNode(null))
  }, [])
  // What a chat app such as LM Studio is given so that it can start the vault's MCP server.
  const mcp = agentKit ? JSON.stringify({ mcpServers: { typecard: { command: node ?? 'node', args: [`${agentKit.path}/.typecard/typecard.mjs`, 'mcp', agentKit.path] } } }, null, 2) : ''
  const sample = decks.find((deck) => deck.scene && deck.items.some((item) => item.prompt.type === 'model3d'))
  const sampleItem = sample?.items.find((item) => item.prompt.type === 'model3d')

  /** A setting with a slider. `words` are more words to find it by. */
  const range = (id: string, label: string, about: string, value: number, min: number, max: number, text: string, onChange: (value: number) => void, disabled = false, words?: string): Entry => ({
    id,
    label,
    about,
    words,
    node: (
      <div className="setting" data-disabled={disabled || undefined}>
        <div className="setting-text">
          <label htmlFor={id}>{label}</label>
          <p>{about}</p>
        </div>
        <div className="setting-control setting-range">
          <Slider id={id} aria-label={label} min={min} max={max} step={1} value={[value]} disabled={disabled} aria-valuetext={text} onValueChange={([next]) => onChange(next)} />
          <span className="setting-value">{text}</span>
        </div>
      </div>
    ),
  })

  /** A setting that is on or off. */
  const toggle = (id: string, label: string, about: string, on: boolean, onChange: (on: boolean) => void, options: { disabled?: boolean; words?: string } = {}): Entry => ({
    id,
    label,
    about,
    words: options.words,
    node: <Switch id={id} label={label} about={about} on={on} disabled={options.disabled} onChange={onChange} />,
  })

  /** A setting drawn in a way of its own, from the same name and line the search reads. */
  const custom = (id: string, label: string, about: string, draw: (label: string, about: string) => ReactNode, words?: string): Entry => ({
    id,
    label,
    about,
    words,
    node: draw(label, about),
  })

  const keys = shortcuts()
  const sway = range(
    'setting-sway',
    'Sway speed',
    'A model turns a little from side to side so its depth shows.',
    settings.sway,
    0,
    SWAY_SPEEDS.length - 1,
    SWAY_SPEEDS[settings.sway].label,
    (sway) => updateSettings({ sway }),
    false,
    'turn rotate move still animation motion',
  )

  const sections: Section[] = [
    {
      id: 'typing',
      title: 'Typing',
      entries: [
        toggle(
          'setting-auto-check',
          'Auto-check',
          'Move on the moment the answer is right. Off, every card waits for Enter.',
          settings.autoCheck,
          (autoCheck) => updateSettings({ autoCheck }),
          { words: 'automatic enter submit next' },
        ),
        toggle(
          'setting-keyboard',
          'Show keyboard',
          'A keyboard under the answer that lights each key as it is pressed. Hidden in the compact window.',
          settings.keyboard,
          (keyboard) => updateSettings({ keyboard }),
          { words: 'on-screen keys typing' },
        ),
        ...SPELLING_RULES.map((rule) =>
          toggle(
            `setting-spelling-${rule.id}`,
            rule.label,
            `${rule.example[1]} is accepted for ${rule.example[0]}, in every set.`,
            settings.spelling[rule.id],
            (on) => updateSettings({ spelling: { ...settings.spelling, [rule.id]: on } }),
            { words: 'spelling short abbreviation accept answer' },
          ),
        ),
      ],
    },
    {
      id: 'lessons',
      title: 'Lessons',
      entries: [
        custom(
          'setting-new-per-day',
          'New items a day',
          `Once this many have been learned in a day, another lesson is still there but is no longer the next thing to do. The app starts at ${NEW_PER_DAY}.`,
          (label, about) => (
            <div className="setting">
              <div className="setting-text">
                <span id="setting-new-label">{label}</span>
                <p>{about}</p>
              </div>
              <div className="setting-control setting-row">
                {settings.newPerDay !== NEW_PER_DAY && (
                  <Button variant="quiet" onClick={() => updateSettings({ newPerDay: NEW_PER_DAY })}>
                    Use {NEW_PER_DAY}
                  </Button>
                )}
                <Stepper
                  value={settings.newPerDay}
                  min={NEW_PER_DAY_RANGE.min}
                  max={NEW_PER_DAY_RANGE.max}
                  labelledBy="setting-new-label"
                  onChange={(newPerDay) => updateSettings({ newPerDay })}
                />
              </div>
            </div>
          ),
          'limit daily per day learn',
        ),
      ],
    },
    {
      id: 'sound',
      title: 'Sound',
      entries: [
        toggle(
          'setting-sound',
          'Key sounds',
          'A click for each key, and a note when a card is done or missed. F2 switches this from anywhere.',
          settings.sound,
          (sound) => updateSettings({ sound }),
          { words: 'audio mute volume quiet click' },
        ),
        toggle(
          'setting-streak',
          'Streak sounds',
          'Each clean answer in a row sounds a step higher than the last.',
          settings.streakSound,
          (streakSound) => updateSettings({ streakSound }),
          { disabled: !settings.sound, words: 'audio pitch note' },
        ),
        range(
          'setting-streak-top',
          'Streak height',
          'How far the note climbs before it stays where it is.',
          settings.streakTop,
          2,
          STREAK_CLIMB.length,
          `+${STREAK_CLIMB[settings.streakTop - 1]} semitones`,
          (streakTop) => {
            updateSettings({ streakTop })
            play('hit', streakTop)
          },
          !settings.sound || !settings.streakSound,
          'audio pitch note semitones',
        ),
      ],
    },
    {
      id: 'cards',
      title: 'Cards',
      entries: [
        range(
          'setting-text-size',
          'Card size',
          'How large cards of words, sums and formulas are drawn during play. A review that mixes them with pictures or models draws everything at the largest of the three sizes, so they line up.',
          settings.textSize,
          0,
          TEXT_SIZES.length - 1,
          TEXT_SIZES[settings.textSize].label,
          (textSize) => updateSettings({ textSize }),
          false,
          'text font word letter bigger smaller large small',
        ),
      ],
    },
    {
      id: 'pictures',
      title: 'Pictures',
      entries: [
        range(
          'setting-image-size',
          'Picture size',
          'How large flags, maps and other pictures are drawn during play.',
          settings.imageSize,
          0,
          IMAGE_SIZES.length - 1,
          IMAGE_SIZES[settings.imageSize].label,
          (imageSize) => updateSettings({ imageSize }),
          false,
          'image photo bigger smaller large small',
        ),
      ],
    },
    {
      id: 'models',
      title: '3D models',
      entries: [
        range(
          'setting-model-size',
          'Model size',
          'How large models are drawn during play.',
          settings.modelSize,
          0,
          MODEL_SIZES.length - 1,
          MODEL_SIZES[settings.modelSize].label,
          (modelSize) => updateSettings({ modelSize }),
          false,
          '3d bones anatomy shapes bigger smaller large small',
        ),
        {
          ...sway,
          node: (
            <>
              {sway.node}
              {sample && sampleItem && (
                <div className="setting-preview" aria-hidden="true">
                  {/* Remounted when the sway is switched on or off, so the picture starts or stops. */}
                  <PromptView key={`${settings.sway === 0 ? 'still' : 'moving'} ${settings.theme} ${settings.accent}`} deck={sample} item={sampleItem} slot="current" stage="copy" />
                </div>
              )}
            </>
          ),
        },
      ],
    },
    {
      id: 'appearance',
      title: 'Appearance',
      entries: [
        custom(
          'setting-theme',
          'Theme',
          'The colours of the whole app. Lammy 10K is its own.',
          (label, about) => (
            <div className="setting setting-stacked">
              <div className="setting-text">
                <span id="setting-theme-label">{label}</span>
                <p>{about}</p>
              </div>
              <div className="setting-control theme-pick" role="group" aria-labelledby="setting-theme-label">
                {THEMES.map((theme) => (
                  <Button key={theme.id}  aria-pressed={settings.theme === theme.id} onClick={() => updateSettings({ theme: theme.id })}>
                    {/* The theme as itself, whatever theme is on now. */}
                    <span className="theme-swatch" aria-hidden="true" style={{ background: theme.colors.ground, color: theme.colors['accent-ink'], borderColor: theme.colors['rule-strong'] }}>
                      10K
                    </span>
                    {theme.name}
                  </Button>
                ))}
              </div>
            </div>
          ),
          `colour color dark light look ${THEMES.map((theme) => theme.name).join(' ')}`,
        ),
        custom(
          'setting-fonts',
          'Fonts',
          'The faces of the whole app: one for names, one for everything read. The answer line stays in its own.',
          (label, about) => (
            <div className="setting setting-stacked">
              <div className="setting-text">
                <span id="setting-fonts-label">{label}</span>
                <p>{about}</p>
              </div>
              <div className="setting-control theme-pick" role="group" aria-labelledby="setting-fonts-label">
                {FONT_THEMES.map((fonts) => (
                  <Button key={fonts.id}  aria-pressed={settings.fonts === fonts.id} onClick={() => updateSettings({ fonts: fonts.id })}>
                    {/* The pair as itself: a capital in the face for names, a small letter in the face for text. */}
                    <span className="font-sample" aria-hidden="true">
                      <span style={{ fontFamily: fonts.display, fontWeight: fonts.weight }}>A</span>
                      <span style={{ fontFamily: fonts.body }}>a</span>
                    </span>
                    {fonts.name}
                  </Button>
                ))}
              </div>
            </div>
          ),
          `font typeface text type look ${FONT_THEMES.map((fonts) => fonts.name).join(' ')}`,
        ),
        custom(
          'setting-accent',
          'Accent',
          'The colour of the next thing to do, of what is due and of what is chosen. Any colour stays readable.',
          (label, about) => (
            <div className="setting">
              <div className="setting-text">
                <label htmlFor="setting-accent">{label}</label>
                <p>{about}</p>
              </div>
              <div className="setting-control setting-row accent-pick">
                {settings.accent && (
                  <Button variant="quiet" onClick={() => updateSettings({ accent: null })}>
                    Use the theme's
                  </Button>
                )}
                <Input
                  id="setting-accent"
                  name="accent"
                  type="color"
                  value={colorsOf(themeOf(settings.theme), settings.accent).accent}
                  onChange={(event) => updateSettings({ accent: event.target.value.toLowerCase() })}
                />
              </div>
            </div>
          ),
          'colour color gold highlight',
        ),
        ...(canZoom
          ? [
              range(
                'setting-zoom',
                'Zoom',
                'How large the whole app is drawn. Ctrl+= and Ctrl+- change it from anywhere, and Ctrl+0 puts it back.',
                Math.max(0, ZOOM_LEVELS.findIndex((level) => level === settings.zoom)),
                0,
                ZOOM_LEVELS.length - 1,
                `${settings.zoom}%`,
                (index) => updateSettings({ zoom: ZOOM_LEVELS[index] }),
                false,
                'scale bigger smaller text size',
              ),
            ]
          : []),
        custom(
          'setting-brand',
          "The brand's look",
          "Lammy 10K's own theme, gold accent and fonts, as the app came.",
          (label, about) => (
            <div className="setting">
              <div className="setting-text">
                <span>{label}</span>
                <p>{about}</p>
              </div>
              <div className="setting-control">
                <Button  disabled={isBrandLook(settings)} onClick={resetLook}>
                  Reset to brand
                </Button>
              </div>
            </div>
          ),
          'reset default colour color',
        ),
      ],
    },
    {
      id: 'shortcuts',
      title: 'Shortcuts',
      entries: SHORTCUTS.map((shortcut) => ({
        id: `shortcut-${shortcut.id}`,
        label: shortcut.label,
        about: shortcut.about,
        words: `key keys ${shortcut.where} ${describe(keys[shortcut.id])} ${keys[shortcut.id]}`,
        node: null,
        shortcut: shortcut.id,
      })),
      draw: (entries) => <ShortcutsTable only={entries.flatMap((entry) => (entry.shortcut ? [entry.shortcut] : []))} />,
    },
    ...(agentKit
      ? [
          {
            id: 'agents',
            title: 'Agents',
            entries: [
              custom(
                'setting-agent-files',
                'Files for agents',
                "AGENTS.md, a skill and a checker in this vault's folder, kept up to date by the app.",
                (label, about) => (
                  <div className="setting">
                    <div className="setting-text">
                      <span>{label}</span>
                      <p>{about}</p>
                    </div>
                    <div className="setting-control">
                      {agentKit.state === 'present' ? (
                        <span className="note">In this vault</span>
                      ) : (
                        <BusyButton busyLabel="Adding…" onClick={agentKit.onAdd}>
                          Add to this vault
                        </BusyButton>
                      )}
                    </div>
                  </div>
                ),
                'agent ai claude skill checker',
              ),
            ],
          },
        ]
      : []),
    ...(agentKit?.state === 'present'
      ? [
          {
            id: 'mcp',
            title: 'MCP server',
            entries: [
              {
                id: 'setting-mcp',
                label: 'For apps that cannot open a folder',
                about: "LM Studio, Claude Desktop and the like start this vault's server from these lines, in their MCP settings.",
                words: 'mcp server node json copy agent ai claude lm studio',
                node: (
              <>
                <div className="setting">
                  <div className="setting-text">
                    <span>For apps that cannot open a folder</span>
                    <p>LM Studio, Claude Desktop and the like start this vault's server from these lines, in their MCP settings. {node ? 'It runs on the Node that comes with Type Card, so nothing else has to be installed.' : 'It needs Node.'}</p>
                  </div>
                  <div className="setting-control">
                    <Button
                     
                      
                      onClick={() => {
                        void navigator.clipboard.writeText(mcp).then(() => setCopied(true))
                      }}
                    >
                      {copied ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                </div>
                <pre className="setting-code">{mcp}</pre>
              </>
                ),
              },
            ],
          },
        ]
      : []),
    ...(canCompact
      ? [
          {
            id: 'window',
            title: 'Window',
            entries: [
              toggle(
                'setting-compact',
                'Compact window',
                'A small window that stays above the others. F3 switches this from anywhere.',
                compact,
                (next) => void setCompact(next),
                { words: 'small always on top float mini' },
              ),
            ],
          },
        ]
      : []),
    {
      id: 'about',
      title: 'About',
      entries: [
        {
          id: 'about',
          label: 'About Type Card',
          about: 'Its version, that it collects no data, where your files are, and its licence.',
          words: `version ${__APP_VERSION__} privacy data telemetry files vault open source mit licence license lammy 10k`,
          node: (
            <div className="about">
              <p className="about-name" translate="no">
                Type Card
              </p>
              <p className="about-by" translate="no">
                Made by Lammy <b>10K</b>
              </p>
              <dl>
                <div>
                  <dt>Version {__APP_VERSION__}</dt>
                  <dd>Spaced repetition where every answer is typed.</dd>
                </div>
                <div>
                  <dt>Collects no data</dt>
                  <dd>Nothing you do here is measured or sent anywhere. The app makes no connection to the internet.</dd>
                </div>
                <div>
                  <dt>Yours, on your computer</dt>
                  <dd>Your sets and your progress are files in your vault folder. They stay there, and can be read without this app.</dd>
                </div>
                <div>
                  <dt>Open source</dt>
                  <dd>The code is under the MIT licence. The example sets carry the licences of where they came from.</dd>
                </div>
              </dl>
            </div>
          ),
        },
      ],
    },
  ]

  // While there is a search, what it found is a section of its own, at the top of the list.
  const found = searchSettings<Entry, Section>(sections, query)
  const searching = query.trim() !== ''
  const foundCount = found.reduce((sum, group) => sum + group.entries.length, 0)
  const listed: { id: string; title: string }[] = searching ? [{ id: RESULTS, title: 'Results' }, ...sections] : sections
  const showing = searching && open === RESULTS ? null : (sections.find((candidate) => candidate.id === open) ?? sections[0])
  const section = showing ?? { id: RESULTS, title: 'Results' }
  const draw = (target: Section, entries: Entry[]) => (target.draw ? target.draw(entries) : entries.map((entry) => <Fragment key={entry.id}>{entry.node}</Fragment>))

  /** Type into the search. A search opens its results; emptying it goes back to the section that was open before. */
  const search = (text: string) => {
    if (text.trim() !== '') {
      if (open !== RESULTS) beforeSearch.current = open
      setOpen(RESULTS)
    } else if (open === RESULTS) setOpen(beforeSearch.current)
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
      initialFocus='[aria-current="page"]' onDismiss={onExit}
      onEscape={() => {
        if (document.activeElement === searchRef.current && query !== '') search('')
        else if (document.activeElement === searchRef.current) onExit()
        else if (bodyRef.current?.contains(document.activeElement)) navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
        else onExit()
      }}
      className="settings"
      aria-label="Settings"
      onKeyDown={(event) => {
        // The panel is walked as the frame is. Among the sections, Up and Down
        // (or K and J) open the one above or below, and Right or Enter steps
        // into it. Inside, the same keys walk its settings (see keys.ts), and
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
            placeholder="Search"
            aria-label="Search settings"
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
                if (searching && open !== RESULTS) setOpen(RESULTS)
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
              Ctrl+F
            </span>
          )}
        </search>
        <nav className="settings-nav" ref={navRef} aria-label="Settings sections">
          {listed.map((candidate) => {
            const count = candidate.id === RESULTS ? foundCount : (found.find((group) => group.section.id === candidate.id)?.entries.length ?? 0)
            return (
              <Button variant="chrome"
                key={candidate.id}
                type="button"
                className="navrow"
                aria-current={candidate.id === section.id ? 'page' : undefined}
                data-unmatched={(searching && candidate.id !== RESULTS && count === 0) || undefined}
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
          <Button variant="quiet" tabIndex={-1} aria-label="Close settings" onClick={onExit}>
            Esc
          </Button>
        </header>
        {showing
          ? draw(showing, showing.entries)
          : found.map((group) => (
              <div key={group.section.id} className="settings-found">
                <h3 className="settings-found-title">{group.section.title}</h3>
                {draw(group.section, group.entries)}
              </div>
            ))}
        {!showing && found.length === 0 && (
          <p className="settings-none" role="status">
            No setting has “{query.trim()}” in it.
          </p>
        )}
      </section>
    </Dialog>
  )
}

interface SwitchProps {
  id: string
  label: string
  about: string
  on: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}

/** One on-or-off setting: its name, what it does, and the switch. */
function Switch({ id, label, about, on, disabled = false, onChange }: SwitchProps) {
  return (
    <div className="setting" data-disabled={disabled || undefined}>
      <div className="setting-text">
        <label htmlFor={id}>{label}</label>
        <p>{about}</p>
      </div>
      <div className="setting-control">
        <UiSwitch id={id} checked={on} disabled={disabled} onCheckedChange={onChange} />
      </div>
    </div>
  )
}
