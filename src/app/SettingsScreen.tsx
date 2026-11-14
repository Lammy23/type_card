import { useEffect, useSyncExternalStore } from 'react'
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
  /** Whether the open vault has the files that explain it to an agent, and how to add them. Null where there is no folder. */
  agentKit: { state: 'present' | 'absent'; onAdd: () => Promise<void> } | null
  onExit: () => void
}

/** Every choice about how the app behaves, on one screen. Each takes effect at once. */
export function SettingsScreen({ decks, agentKit, onExit }: Props) {
  const settings = useSettings()
  const compact = useCompact()
  const sample = decks.find((deck) => deck.scene && deck.items.some((item) => item.prompt.type === 'model3d'))
  const sampleItem = sample?.items.find((item) => item.prompt.type === 'model3d')

  // Start on the first setting, so the arrows work at once.
  useEffect(() => {
    document.getElementById('setting-auto-check')?.focus()
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onExit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onExit])

  return (
    <main className="screen settings" data-arrow-nav>
      <header className="play-head">
        <button type="button" className="btn" onClick={onExit}>
          <kbd>Esc</kbd> Home
        </button>
        <h1 className="play-title">Settings</h1>
      </header>

      <section className="setting-group" aria-labelledby="settings-typing">
        <h2 id="settings-typing">Typing</h2>
        <Switch
          id="setting-auto-check"
          label="Auto-check"
          about="Move on the moment the answer is right. Off, every card waits for Enter, including copied answers."
          on={settings.autoCheck}
          onChange={(autoCheck) => updateSettings({ autoCheck })}
        />
        <Switch
          id="setting-keyboard"
          label="Show keyboard"
          about="A keyboard under the answer that lights each key as you press it. While the answer is on screen, in Copy and when retyping after a miss, it also marks the next key. Hidden in the compact window."
          on={settings.keyboard}
          onChange={(keyboard) => updateSettings({ keyboard })}
        />
      </section>

      <section className="setting-group" aria-labelledby="settings-spelling">
        <h2 id="settings-spelling">Short spellings</h2>
        <p className="setting-group-about">
          Shortenings every set accepts. Other names a set accepts, such as Bosnia for Bosnia and Herzegovina, are chosen
          for each set on its Mastery screen.
        </p>
        {SPELLING_RULES.map((rule) => (
          <Switch
            key={rule.id}
            id={`setting-spelling-${rule.id}`}
            label={rule.label}
            about={`${rule.example[1]} is accepted for ${rule.example[0]}.`}
            on={settings.spelling[rule.id]}
            onChange={(on) => updateSettings({ spelling: { ...settings.spelling, [rule.id]: on } })}
          />
        ))}
      </section>

      <section className="setting-group" aria-labelledby="settings-sound">
        <h2 id="settings-sound">Sound</h2>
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
          about="Each clean answer in a row sounds a step higher than the last. A miss starts the climb again."
          on={settings.streakSound}
          disabled={!settings.sound}
          onChange={(streakSound) => updateSettings({ streakSound })}
        />
        <div className="setting" data-disabled={!settings.sound || !settings.streakSound || undefined}>
          <div className="setting-text">
            <label htmlFor="setting-streak-top">Streak height</label>
            <p>How far the note climbs before it stays where it is. Moving the slider plays the top note.</p>
          </div>
          <div className="setting-control setting-range">
            <input
              id="setting-streak-top"
              type="range"
              min={2}
              max={STREAK_CLIMB.length}
              step={1}
              value={settings.streakTop}
              disabled={!settings.sound || !settings.streakSound}
              aria-valuetext={`${STREAK_CLIMB[settings.streakTop - 1]} semitones`}
              onChange={(event) => {
                const streakTop = Number(event.target.value)
                updateSettings({ streakTop })
                play('hit', streakTop)
              }}
            />
            <span className="setting-value">+{STREAK_CLIMB[settings.streakTop - 1]} semitones</span>
          </div>
        </div>
      </section>

      <section className="setting-group" aria-labelledby="settings-pictures">
        <h2 id="settings-pictures">Pictures</h2>
        <div className="setting">
          <div className="setting-text">
            <label htmlFor="setting-image-size">Picture size</label>
            <p>How large flags, maps and other pictures are drawn during play. Larger sizes still leave room for the answer.</p>
          </div>
          <div className="setting-control setting-range">
            <input
              id="setting-image-size"
              type="range"
              min={0}
              max={IMAGE_SIZES.length - 1}
              step={1}
              value={settings.imageSize}
              aria-valuetext={IMAGE_SIZES[settings.imageSize].label}
              onChange={(event) => updateSettings({ imageSize: Number(event.target.value) })}
            />
            <span className="setting-value">{IMAGE_SIZES[settings.imageSize].label}</span>
          </div>
        </div>
      </section>

      <section className="setting-group" aria-labelledby="settings-models">
        <h2 id="settings-models">3D models</h2>
        <div className="setting">
          <div className="setting-text">
            <label htmlFor="setting-model-size">Model size</label>
            <p>How large models are drawn during play. Larger sizes still leave room for the answer.</p>
          </div>
          <div className="setting-control setting-range">
            <input
              id="setting-model-size"
              type="range"
              min={0}
              max={MODEL_SIZES.length - 1}
              step={1}
              value={settings.modelSize}
              aria-valuetext={MODEL_SIZES[settings.modelSize].label}
              onChange={(event) => updateSettings({ modelSize: Number(event.target.value) })}
            />
            <span className="setting-value">{MODEL_SIZES[settings.modelSize].label}</span>
          </div>
        </div>
        <div className="setting">
          <div className="setting-text">
            <label htmlFor="setting-sway">Sway speed</label>
            <p>A model turns a little from side to side so its depth shows without dragging it. Still stops it.</p>
          </div>
          <div className="setting-control setting-range">
            <input
              id="setting-sway"
              type="range"
              min={0}
              max={SWAY_SPEEDS.length - 1}
              step={1}
              value={settings.sway}
              aria-valuetext={SWAY_SPEEDS[settings.sway].label}
              onChange={(event) => updateSettings({ sway: Number(event.target.value) })}
            />
            <span className="setting-value">{SWAY_SPEEDS[settings.sway].label}</span>
          </div>
        </div>
        {sample && sampleItem && (
          <div className="setting-preview" aria-hidden="true">
            {/* Remounted when the sway is switched on or off, so the picture starts or stops. */}
            <PromptView key={settings.sway === 0 ? 'still' : 'moving'} deck={sample} item={sampleItem} slot="current" stage="copy" />
          </div>
        )}
      </section>

      <section className="setting-group" aria-labelledby="settings-shortcuts">
        <h2 id="settings-shortcuts">Shortcuts</h2>
        <p className="setting-group-about">
          Keys you can change. During play every letter is part of an answer, so a shortcut needs Ctrl or Alt with a
          letter, or a key that types nothing, such as an arrow or End.
        </p>
        <ShortcutsTable />
      </section>

      {agentKit && (
        <section className="setting-group" aria-labelledby="settings-agents">
          <h2 id="settings-agents">Agents</h2>
          <div className="setting">
            <div className="setting-text">
              <span>Files for agents</span>
              <p>
                AGENTS.md and a skill in this vault's folder, so that an agent opened there, such as Claude Code, knows how
                to write a set and can check it. The app keeps them up to date and leaves alone any you change.
              </p>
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
        </section>
      )}

      {canCompact && (
        <section className="setting-group" aria-labelledby="settings-window">
          <h2 id="settings-window">Window</h2>
          <Switch
            id="setting-compact"
            label="Compact window"
            about="A small window that stays above the others, for typing beside a video. F3 switches this from anywhere."
            on={compact}
            onChange={(next) => void setCompact(next)}
          />
        </section>
      )}
    </main>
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
        <button
          id={id}
          type="button"
          className="switch"
          role="switch"
          aria-checked={on}
          disabled={disabled}
          onClick={() => onChange(!on)}
        >
          <span className="switch-knob" />
          <span className="switch-label">{on ? 'On' : 'Off'}</span>
        </button>
      </div>
    </div>
  )
}
