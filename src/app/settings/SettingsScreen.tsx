import { Slider } from '../../lammy-kit/ui/slider.tsx'
import { Input } from '../../lammy-kit/ui/input.tsx'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { IMAGE_SIZES, MODEL_SIZES, NEW_PER_DAY_RANGE, STREAK_CLIMB, SWAY_SPEEDS, TEXT_SIZES, ZOOM_LEVELS, getSettings, isBrandLook, onSettingsChange, resetLook, shortcuts, updateSettings, type Settings } from '../../settings.ts'
import { describe, SHORTCUTS, type ShortcutId } from '../../shortcuts.ts'
import { SPELLING_RULES } from '../../core/answers/spelling.ts'
import { NEW_PER_DAY } from '../../core/study/today.ts'
import type { Deck } from '../../core/sets/types.ts'
import { colorsOf, FONT_THEMES, themeOf, THEMES } from '../../theme.ts'
import { BusyButton } from '../../lammy-kit/BusyButton.tsx'
import { canCompact, setCompact, useCompact } from '../shell/compact.ts'
import { PromptView } from '../study/PromptView.tsx'
import { ShortcutsTable } from './ShortcutsTable.tsx'
import { Stepper } from '../../lammy-kit/Stepper.tsx'
import { canZoom } from '../shell/zoom.ts'
import { play } from '../study/sound.ts'
import { isDesktop } from '../../vault/index.ts'
import { checkForUpdate, openReleasePage, useUpdate } from '../update.ts'
import { creditsFor } from '../../credits/credits.ts'
import { bundledNode } from '../../vault/tauri.ts'
import { Switch as UiSwitch } from '../../lammy-kit/ui/switch.tsx'
import { Button } from '../../lammy-kit/ui/button.tsx'
import { SettingsPanel, type SettingEntry, type SettingSection } from '../../lammy-kit/SettingsPanel.tsx'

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
interface Entry extends SettingEntry {
  node: ReactNode
  /** For a row of the shortcuts table, which is drawn whole by the table. */
  shortcut?: ShortcutId
}

interface Section extends SettingSection<Entry> {}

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
  const update = useUpdate()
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
        custom(
          'setting-check-now',
          'Check for updates',
          !isDesktop ? 'The installed app does this. A browser tab does not.' : update.checking ? 'Asking GitHub…' : (update.said ?? 'Asks GitHub for the newest version, once.'),
          (label, about) => (
            <div className="setting" data-disabled={!isDesktop || undefined}>
              <div className="setting-text">
                <span>{label}</span>
                <p role="status">{about}</p>
              </div>
              <div className="setting-control setting-row">
                <Button disabled={!isDesktop} onClick={() => void checkForUpdate()}>
                  Check now
                </Button>
                {update.newer && <Button onClick={() => openReleasePage(update.newer!)}>Get {update.newer}</Button>}
              </div>
            </div>
          ),
          'check now version update release newer new github upgrade',
        ),
        toggle(
          'setting-check-updates',
          'Check by itself',
          'At each start and once a day, with a notice in the status bar when a newer version is out.',
          settings.checkForUpdates,
          (checkForUpdates) => updateSettings({ checkForUpdates }),
          { disabled: !isDesktop, words: 'version update release automatic daily github' },
        ),
        {
          id: 'about',
          label: 'About Type Card',
          about: 'Its version, that it collects no data, where your files are, and its licence.',
          words: `version ${__APP_VERSION__} privacy data telemetry files vault open source mit licence license credits pictures flags maps lammy 10k`,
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
                  <dd>
                    Nothing you do here is measured or sent anywhere. The app goes online only to check for updates, and only when you ask: with Check now, or once you turn on Check by itself. GitHub then sees your network address.
                  </dd>
                </div>
                <div>
                  <dt>Yours, on your computer</dt>
                  <dd>Your sets and your progress are files in your vault folder. They stay there, and can be read without this app.</dd>
                </div>
                <div>
                  <dt>Open source</dt>
                  <dd>The code is under the MIT licence. The example sets carry the licences of where they came from.</dd>
                </div>
                <div>
                  <dt>Pictures in the example sets</dt>
                  <dd>
                    From Flagpedia and Wikimedia Commons. Most are in the public domain. These are shared under a licence that asks for credit:
                    <ul className="about-credits">
                      {['flags', 'canada'].flatMap(creditsFor).map((credit) => (
                        <li key={`${credit.by} ${credit.licence}`}>
                          {credit.what}: {credit.by}, {credit.licence}, {credit.licenceUrl}
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
              </dl>
            </div>
          ),
        },
      ],
    },
  ]

  return <SettingsPanel sections={sections} onExit={onExit} initialSection="typing" />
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
