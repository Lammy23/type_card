import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { IMAGE_SIZES, MODEL_SIZES, STREAK_CLIMB, SWAY_SPEEDS, getSettings, onSettingsChange, updateSettings, type Settings } from '../settings.ts'
import { SPELLING_RULES } from '../core/spelling.ts'
import type { Deck } from '../core/types.ts'
import { BusyButton } from './BusyButton.tsx'
import { canCompact, setCompact, useCompact } from './compact.ts'
import { PromptView } from './PromptView.tsx'
import { ShortcutsTable } from './ShortcutsTable.tsx'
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
              <PromptView key={settings.sway === 0 ? 'still' : 'moving'} deck={sample} item={sampleItem} slot="current" stage="copy" />
            </div>
          )}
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
  ]
  const section = sections.find((candidate) => candidate.id === open) ?? sections[0]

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
    >
      <nav className="settings-nav" aria-label="Settings sections">
        {sections.map((candidate) => (
          <button key={candidate.id} type="button" className="navrow" aria-current={candidate.id === section.id ? 'page' : undefined} onClick={() => setOpen(candidate.id)}>
            <span className="navrow-name">{candidate.title}</span>
          </button>
        ))}
      </nav>
      <section className="settings-body" data-arrow-nav aria-labelledby="settings-title">
        <header className="settings-head">
          <h2 id="settings-title">{section.title}</h2>
          <button type="button" className="btn btn-quiet" onClick={onExit}>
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
