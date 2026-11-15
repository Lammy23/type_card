import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { IMAGE_SIZES, MODEL_SIZES, NEW_PER_DAY_RANGE, STREAK_CLIMB, SWAY_SPEEDS, TEXT_SIZES, ZOOM_LEVELS, getSettings, isBrandLook, onSettingsChange, resetLook, updateSettings, type Settings } from '../settings.ts'
import { SPELLING_RULES } from '../core/spelling.ts'
import { NEW_PER_DAY } from '../core/today.ts'
import type { Deck } from '../core/types.ts'
import { colorsOf, FONT_THEMES, themeOf, THEMES } from '../theme.ts'
import { BusyButton } from './BusyButton.tsx'
import { canCompact, setCompact, useCompact } from './compact.ts'
import { firstControl } from './keys.ts'
import { PromptView } from './PromptView.tsx'
import { ShortcutsTable } from './ShortcutsTable.tsx'
import { Stepper } from './Stepper.tsx'
import { canZoom } from './zoom.ts'
import { play } from './sound.ts'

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

/**
 * Every choice about how the app behaves, in a panel over the frame with a
 * section for each kind of thing. Each choice takes effect at once.
 */
export function SettingsScreen({ decks, agentKit, onExit }: Props) {
  const settings = useSettings()
  const compact = useCompact()
  const ref = useRef<HTMLDialogElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLElement>(null)
  const [open, setOpen] = useState('typing')
  const [copied, setCopied] = useState(false)
  // What a chat app such as LM Studio is given so that it can start the vault's MCP server.
  const mcp = agentKit ? JSON.stringify({ mcpServers: { typecard: { command: 'node', args: [`${agentKit.path}/.typecard/typecard.mjs`, 'mcp', agentKit.path] } } }, null, 2) : ''
  const sample = decks.find((deck) => deck.scene && deck.items.some((item) => item.prompt.type === 'model3d'))
  const sampleItem = sample?.items.find((item) => item.prompt.type === 'model3d')

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])

  const range = (id: string, label: string, about: string, value: number, min: number, max: number, text: string, onChange: (value: number) => void, disabled = false) => (
    <div className="setting" data-disabled={disabled || undefined}>
      <div className="setting-text">
        <label htmlFor={id}>{label}</label>
        <p>{about}</p>
      </div>
      <div className="setting-control setting-range">
        <input id={id} type="range" min={min} max={max} step={1} value={value} disabled={disabled} aria-valuetext={text} onChange={(event) => onChange(Number(event.target.value))} />
        <span className="setting-value">{text}</span>
      </div>
    </div>
  )

  const sections: { id: string; title: string; body: ReactNode }[] = [
    {
      id: 'typing',
      title: 'Typing',
      body: (
        <>
          <Switch
            id="setting-auto-check"
            label="Auto-check"
            about="Move on the moment the answer is right. Off, every card waits for Enter."
            on={settings.autoCheck}
            onChange={(autoCheck) => updateSettings({ autoCheck })}
          />
          <Switch
            id="setting-keyboard"
            label="Show keyboard"
            about="A keyboard under the answer that lights each key as it is pressed. Hidden in the compact window."
            on={settings.keyboard}
            onChange={(keyboard) => updateSettings({ keyboard })}
          />
          {SPELLING_RULES.map((rule) => (
            <Switch
              key={rule.id}
              id={`setting-spelling-${rule.id}`}
              label={rule.label}
              about={`${rule.example[1]} is accepted for ${rule.example[0]}, in every set.`}
              on={settings.spelling[rule.id]}
              onChange={(on) => updateSettings({ spelling: { ...settings.spelling, [rule.id]: on } })}
            />
          ))}
        </>
      ),
    },
    {
      id: 'lessons',
      title: 'Lessons',
      body: (
        <div className="setting">
          <div className="setting-text">
            <span id="setting-new-label">New items a day</span>
            <p>
              Once this many have been learned in a day, another lesson is still there but is no longer the next thing to do. The app starts at {NEW_PER_DAY}.
            </p>
          </div>
          <div className="setting-control setting-row">
            {settings.newPerDay !== NEW_PER_DAY && (
              <button type="button" className="btn btn-quiet" onClick={() => updateSettings({ newPerDay: NEW_PER_DAY })}>
                Use {NEW_PER_DAY}
              </button>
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
    },
    {
      id: 'sound',
      title: 'Sound',
      body: (
        <>
          <Switch
            id="setting-sound"
            label="Key sounds"
            about="A click for each key, and a note when a card is done or missed. F2 switches this from anywhere."
            on={settings.sound}
            onChange={(sound) => updateSettings({ sound })}
          />
          <Switch
            id="setting-streak"
            label="Streak sounds"
            about="Each clean answer in a row sounds a step higher than the last."
            on={settings.streakSound}
            disabled={!settings.sound}
            onChange={(streakSound) => updateSettings({ streakSound })}
          />
          {range(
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
          )}
        </>
      ),
    },
    {
      id: 'cards',
      title: 'Cards',
      body: range(
        'setting-text-size',
        'Card size',
        'How large cards of words, sums and formulas are drawn during play. A review that mixes them with pictures or models draws everything at the largest of the three sizes, so they line up.',
        settings.textSize,
        0,
        TEXT_SIZES.length - 1,
        TEXT_SIZES[settings.textSize].label,
        (textSize) => updateSettings({ textSize }),
      ),
    },
    {
      id: 'pictures',
      title: 'Pictures',
      body: range(
        'setting-image-size',
        'Picture size',
        'How large flags, maps and other pictures are drawn during play.',
        settings.imageSize,
        0,
        IMAGE_SIZES.length - 1,
        IMAGE_SIZES[settings.imageSize].label,
        (imageSize) => updateSettings({ imageSize }),
      ),
    },
    {
      id: 'models',
      title: '3D models',
      body: (
        <>
          {range(
            'setting-model-size',
            'Model size',
            'How large models are drawn during play.',
            settings.modelSize,
            0,
            MODEL_SIZES.length - 1,
            MODEL_SIZES[settings.modelSize].label,
            (modelSize) => updateSettings({ modelSize }),
          )}
          {range(
            'setting-sway',
            'Sway speed',
            'A model turns a little from side to side so its depth shows.',
            settings.sway,
            0,
            SWAY_SPEEDS.length - 1,
            SWAY_SPEEDS[settings.sway].label,
            (sway) => updateSettings({ sway }),
          )}
          {sample && sampleItem && (
            <div className="setting-preview" aria-hidden="true">
              {/* Remounted when the sway is switched on or off, so the picture starts or stops. */}
              <PromptView key={`${settings.sway === 0 ? 'still' : 'moving'} ${settings.theme} ${settings.accent}`} deck={sample} item={sampleItem} slot="current" stage="copy" />
            </div>
          )}
        </>
      ),
    },
    {
      id: 'appearance',
      title: 'Appearance',
      body: (
        <>
          <div className="setting setting-stacked">
            <div className="setting-text">
              <span id="setting-theme-label">Theme</span>
              <p>The colours of the whole app. Lammy 10K is its own.</p>
            </div>
            <div className="setting-control theme-pick" role="group" aria-labelledby="setting-theme-label">
              {THEMES.map((theme) => (
                <button key={theme.id} type="button" className="btn" aria-pressed={settings.theme === theme.id} onClick={() => updateSettings({ theme: theme.id })}>
                  {/* The theme as itself, whatever theme is on now. */}
                  <span className="theme-swatch" aria-hidden="true" style={{ background: theme.colors.ground, color: theme.colors['accent-ink'], borderColor: theme.colors['rule-strong'] }}>
                    10K
                  </span>
                  {theme.name}
                </button>
              ))}
            </div>
          </div>
          <div className="setting setting-stacked">
            <div className="setting-text">
              <span id="setting-fonts-label">Fonts</span>
              <p>The faces of the whole app: one for names, one for everything read. The answer line stays in its own.</p>
            </div>
            <div className="setting-control theme-pick" role="group" aria-labelledby="setting-fonts-label">
              {FONT_THEMES.map((fonts) => (
                <button key={fonts.id} type="button" className="btn" aria-pressed={settings.fonts === fonts.id} onClick={() => updateSettings({ fonts: fonts.id })}>
                  {/* The pair as itself: a capital in the face for names, a small letter in the face for text. */}
                  <span className="font-sample" aria-hidden="true">
                    <span style={{ fontFamily: fonts.display, fontWeight: fonts.weight }}>A</span>
                    <span style={{ fontFamily: fonts.body }}>a</span>
                  </span>
                  {fonts.name}
                </button>
              ))}
            </div>
          </div>
          <div className="setting">
            <div className="setting-text">
              <label htmlFor="setting-accent">Accent</label>
              <p>The colour of the next thing to do, of what is due and of what is chosen. Any colour stays readable.</p>
            </div>
            <div className="setting-control setting-row accent-pick">
              {settings.accent && (
                <button type="button" className="btn btn-quiet" onClick={() => updateSettings({ accent: null })}>
                  Use the theme's
                </button>
              )}
              <input
                id="setting-accent"
                name="accent"
                type="color"
                value={colorsOf(themeOf(settings.theme), settings.accent).accent}
                onChange={(event) => updateSettings({ accent: event.target.value.toLowerCase() })}
              />
            </div>
          </div>
          {canZoom &&
            range(
              'setting-zoom',
              'Zoom',
              'How large the whole app is drawn. Ctrl+= and Ctrl+- change it from anywhere, and Ctrl+0 puts it back.',
              Math.max(0, ZOOM_LEVELS.findIndex((level) => level === settings.zoom)),
              0,
              ZOOM_LEVELS.length - 1,
              `${settings.zoom}%`,
              (index) => updateSettings({ zoom: ZOOM_LEVELS[index] }),
            )}
          <div className="setting">
            <div className="setting-text">
              <span>The brand's look</span>
              <p>Lammy 10K's own theme, gold accent and fonts, as the app came.</p>
            </div>
            <div className="setting-control">
              <button type="button" className="btn" disabled={isBrandLook(settings)} onClick={resetLook}>
                Reset to brand
              </button>
            </div>
          </div>
        </>
      ),
    },
    { id: 'shortcuts', title: 'Shortcuts', body: <ShortcutsTable /> },
    ...(agentKit
      ? [
          {
            id: 'agents',
            title: 'Agents',
            body: (
              <div className="setting">
                <div className="setting-text">
                  <span>Files for agents</span>
                  <p>AGENTS.md, a skill and a checker in this vault's folder, kept up to date by the app.</p>
                </div>
                <div className="setting-control">
                  {agentKit.state === 'present' ? (
                    <span className="note">In this vault</span>
                  ) : (
                    <BusyButton className="btn" busyLabel="Adding…" onClick={agentKit.onAdd}>
                      Add to this vault
                    </BusyButton>
                  )}
                </div>
              </div>
            ),
          },
        ]
      : []),
    ...(agentKit?.state === 'present'
      ? [
          {
            id: 'mcp',
            title: 'MCP server',
            body: (
              <>
                <div className="setting">
                  <div className="setting-text">
                    <span>For apps that cannot open a folder</span>
                    <p>LM Studio, Claude Desktop and the like start this vault's server from these lines, in their MCP settings. It needs Node.</p>
                  </div>
                  <div className="setting-control">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        void navigator.clipboard.writeText(mcp).then(() => setCopied(true))
                      }}
                    >
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <pre className="setting-code">{mcp}</pre>
              </>
            ),
          },
        ]
      : []),
    ...(canCompact
      ? [
          {
            id: 'window',
            title: 'Window',
            body: (
              <Switch
                id="setting-compact"
                label="Compact window"
                about="A small window that stays above the others. F3 switches this from anywhere."
                on={compact}
                onChange={(next) => void setCompact(next)}
              />
            ),
          },
        ]
      : []),
    {
      id: 'about',
      title: 'About',
      body: (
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
  ]
  const section = sections.find((candidate) => candidate.id === open) ?? sections[0]

  // Walking the sections with the keyboard keeps the focus on the one that is open.
  useEffect(() => {
    if (navRef.current?.contains(document.activeElement)) navRef.current.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
  }, [section.id])

  return (
    <dialog
      ref={ref}
      className="settings"
      aria-label="Settings"
      onCancel={(event) => {
        event.preventDefault()
        onExit()
      }}
      onClick={(event) => {
        // A click on the dimmed window around the panel closes it.
        if (event.target === ref.current) onExit()
      }}
      onKeyDown={(event) => {
        // The panel is walked as the frame is. Among the sections, Up and Down
        // (or K and J) open the one above or below, and Right or Enter steps
        // into it. Inside, the same keys walk its settings (see keys.ts), and
        // Escape steps back out to the sections. Escape there closes the panel.
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
        const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
        if (bodyRef.current?.contains(document.activeElement)) {
          if (key !== 'Escape') return
          event.preventDefault()
          navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus()
          return
        }
        const step = key === 'ArrowDown' || key === 'j' ? 1 : key === 'ArrowUp' || key === 'k' ? -1 : 0
        if (step !== 0) {
          event.preventDefault()
          const at = sections.findIndex((candidate) => candidate.id === section.id)
          const next = sections[Math.max(0, Math.min(sections.length - 1, at + step))]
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
      <nav className="settings-nav" ref={navRef} aria-label="Settings sections">
        {sections.map((candidate) => (
          <button key={candidate.id} type="button" className="navrow" aria-current={candidate.id === section.id ? 'page' : undefined} onClick={() => setOpen(candidate.id)}>
            <span className="navrow-name">{candidate.title}</span>
          </button>
        ))}
      </nav>
      <section className="settings-body" data-arrow-nav="focus" ref={bodyRef} aria-labelledby="settings-title">
        <header className="settings-head">
          <h2 id="settings-title">{section.title}</h2>
          {/* For the mouse. The keyboard has the key it names, so the arrows pass it by. */}
          <button type="button" className="btn btn-quiet" tabIndex={-1} onClick={onExit}>
            Esc
          </button>
        </header>
        {section.body}
      </section>
    </dialog>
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
        <button id={id} type="button" className="switch" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}>
          <span className="switch-knob" />
          <span className="switch-label">{on ? 'On' : 'Off'}</span>
        </button>
      </div>
    </div>
  )
}
