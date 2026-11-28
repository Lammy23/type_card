---
name: lammy-10k
description: House rules for every Lammy 10K program. The brand (near-black, white, gold), the promises (MIT and open source, no data collected, local first, native installer, the whole program usable from the keyboard), the components (shadcn/ui, Lucide icons), and how a desktop app has to behave (cursors, text selection, titlebar, sidebar, scrolling, density, keyboard, motion). Use when designing, building or reviewing any interface in a Lammy 10K program, together with frontend-design, emil-design-eng and web-design-guidelines.
---

# Lammy 10K

Lammy 10K is the developer. Each program has a name of its own (Type Card is one) and is recognisably from the same hand. These rules hold for all of them.

## How this fits with the other three skills

| Skill                   | Its job                                                              | When                    |
| ----------------------- | -------------------------------------------------------------------- | ----------------------- |
| `frontend-design`       | The design direction: palette, type, layout, copy                    | Before building         |
| `emil-design-eng`       | Motion and feel: whether to animate, easing, duration, press states  | While building          |
| `web-design-guidelines` | A review of the built code, by file and line                         | After a screen is built |
| `lammy-10k` (this one)  | The brand, the promises, the component library, and desktop behaviour | All the way through    |

Where they disagree, this skill wins. The cases that come up:

- `frontend-design` lists a near-black ground with one bright accent as an overused look. Here it is the brand. Follow the brand, and put the freedom the brief leaves into type, layout and copy.
- `web-design-guidelines` is written for websites. Skip its rules about URLs holding state, deep links, `<a>` for navigation, preconnect and hydration: a desktop app has no address bar. Skip Title Case: programs here use sentence case. Its pointer-cursor habits are overruled by the desktop rules below. Everything else in it applies.
- `emil-design-eng` opens with a line to say when it is invoked with no question. When it is being followed as part of a task, do the task.

## The kit

These rules, the other three skills and the shared components live in one place: the Lammy 10K kit, `../lammy_10k`, all lowercase. A program has copies of the skills in `.skills/` and of the components it lists in `src/lammy-kit/`, made by `npm run kit`. In a git worktree `../lammy_10k` is not there: run `node /share/Projects/lammy_10k/sync.mjs .` instead. The `kit` script it writes stays `node ../lammy_10k/sync.mjs .`.

**Never edit a kit copy inside a program.** Every copied component starts with `// From the Lammy 10K kit. Change it there, not here.`, and `npm run kit` refuses to write over a copy that was changed.

**Read both rules before touching a component.**

### Rule 1: when a component moves into the kit

- **When a second program needs it, not before.** Build a new component inside the program. Move it to the kit the first time another program wants it.
- **It must not know which program it is in.** The test: could bet_box use this without knowing what a deck is? If it imports the program's store, types, routes or wording, first split it into a general part that takes everything through props, which goes to the kit, and a wrapper that stays in the program.
- **Exceptions:** the base pieces (the shadcn/ui wrappers, the icons and the theme) are in the kit from the start. The developer can also mark a component "kit-bound" from the start.

### Rule 2: changing a component that is in the kit

Ask: is this change right for every program?

| The change | Where it goes |
| --- | --- |
| A bug fix, an accessibility fix or a house-rule fix | The kit. If it is wrong in one program, it is wrong in all of them. |
| Something only this program needs | Leave the kit copy alone. Wrap it in the program's code, such as a `StudyConfirm` around the kit's `Confirm`. |
| A new option that some programs want | The kit, as an optional prop whose default keeps today's behaviour. |
| A renamed prop, a different default or a different look | The kit, and every program is updated in the same piece of work. |

### Who may change it, and what follows

1. **Approval.** Agents may fix bugs in the kit on their own. A new component or a breaking change needs the developer's yes, asked for in a ticket labelled `kit`.
2. **Updating the programs.** Whoever changes the kit also runs `npm run kit` in every program and checks that each one still builds. In Multica, a kit change that touches the programs is a parent ticket in lammy_10k with one sub-ticket for each program's project.
3. **Rule of two.** It is strict, except for what the developer marks "kit-bound" up front.

A change to a skill needs the developer's yes. When a rule seems wrong, or a case comes up that none covers, stop and say so, with the change you would make. Do not work around it in the program.

## The brand

Three colours from the brand's own artwork. Nothing else is a brand colour.

| Name  | Hex       | Used for                                                                      |
| ----- | --------- | ----------------------------------------------------------------------------- |
| Black | `#0e0e10` | The ground. Most of every window is this.                                     |
| White | `#ffffff` | Text                                                                          |
| Gold  | `#f5b800` | The accent: the one next thing to do, what is selected, what is due, the mark |

- Gold is scarce. One filled gold button per screen at most. If gold is on more than about a twentieth of the window, something that should be white is gold.
- The mark is the text `10K` in gold, in the display face. It sits small in a corner, as it does on the stream screens. It is never a button's label and never decoration inside content.
- The display face is a tall, condensed, capitals-only sans: Bebas Neue. It is for names and moments: a program's name, a screen's title, a big figure, the line at the end of a session. Never for running text, labels, buttons or anything a person types, because it has no lower case.
- The text face is Montserrat, in sentence case. Labels, buttons and table headings are sentence case too. Capitals come from the display face and from nowhere else.
- Fonts ship inside the program. Never load a font, a script or a stylesheet from the network.

The two faces were identified from the artwork, not from a font file. If the brand's source files name different ones, change the two font tokens and this section.

## Themes are data

The brand theme is the default, and it is one theme among several. Colour never appears in a component.

- Every colour a component uses is a token (`--ground`, `--ink`, `--accent` and so on). A literal hex value in a component's styles is a bug.
- A theme is a plain object: a name, whether it is dark or light, and one value for each token. Adding a theme means adding an object, with no new CSS.
- Tokens that follow from others (the hover tint, the selected tint, a ramp) are worked out from them with `color-mix`, so a new theme does not have to list them.
- The accent has two tokens: `--accent` for fills, with `--on-accent` for what sits on it, and `--accent-ink` for text, thin lines and the focus ring. In a dark theme they are the same gold. On a light ground gold fails as text, so `--accent-ink` is darker.
- The person can pick the theme, and can set the accent to a colour of their own. Text on the ground keeps a contrast of at least 4.5 to 1 whatever they pick.
- The theme is on the page before the first paint. No flash of another theme at start.
- A program ships the brand theme, a light theme, and may ship more.

### Fonts are themes too

The brand's pair is the default, and it is one font theme among several. Settings offers the others beside the colour themes, and the two are chosen apart: any fonts with any colours.

- A font theme is a plain object: a name, a display face, a text face, a mono face, and how the display face is set (its weight, its size against the brand's, its letter-spacing, its line height). Adding one means adding an object.
- A component names a role, never a face: `--font-display`, `--font-body`, `--font-mono`. A font family written into a component's styles is a bug, as a hex value is.
- Display sizes in the stylesheet are the brand's, drawn for tall, narrow capitals. A face of ordinary width is scaled down from them by its theme, so a title never outgrows its place.
- A program ships the brand pair and two or three others that differ in kind, not in detail: say a plain sans pair, a serif for reading, a mono. Not four sans faces that look alike.
- Every face ships inside the program. A font theme never causes a request.
- The maker's mark, `10K`, and the line that names the maker stay in the brand's display face whatever fonts are chosen (`--font-brand`). A logo does not change with a setting.
- The fonts are on the page before the first paint, as the colours are.

### Back to the brand

Where the person chooses colours and fonts, one control puts both back to the brand's: its theme, its accent, its fonts. It touches nothing else, and it is disabled when the program already looks that way.

In Type Card the colour themes and the font themes are in `src/theme.ts`, the tokens in `src/app/styles.css`, and the choices in Settings under Appearance.

## The promises

These are promises to the people who use the programs. A design or a dependency that breaks one is wrong however good it looks.

1. **MIT licence, open source.** The repository has a `LICENSE` file. Anything bundled that is under another licence is named with its licence.
2. **No data is collected. Ever.** No analytics, no telemetry, no crash reports sent anywhere, no "anonymous" usage counts, no check for updates that the person did not ask for. There is no consent banner because there is nothing to consent to. The program says so once, plainly, where a person would look (About).
3. **Local first.** What a person makes lives in files in a folder they chose and can read without the program. The program works in full with no network. Where a program needs a server, the server is a local process on the same machine (standard input and output, or localhost), started by the person or by the program. Sync, if there is any, goes through a folder the person already syncs.
4. **Native.** Programs are installed from an `.exe` and run in a window of their own. They are built to feel like desktop programs, which is what the next section is for.
5. **The whole program works from the keyboard.** Every screen, every control and every action can be reached and used without touching the mouse. This one is for the people who live in Vim: wherever a list or a row of controls can be walked, `J` and `K` walk it, beside the arrow keys, and `Esc` always steps back out. A feature that needs the mouse is not finished.

In practice: the program makes no request to any address that is not the machine itself. Links to the outside open in the person's browser, never inside the program's window.

## Components

Every program builds its interface from shadcn/ui. A control it needs (a button, a field, a menu, a dialog, tabs, a switch) comes from the kit if the kit has it. If not, it starts as the shadcn/ui component, added with `npx shadcn@latest add`, never written from scratch or taken from another library. That copy is the program's own code until Rule 1 moves it to the kit, and is changed to follow the rules here: the house tokens, desktop sizes, the arrow cursor and the house motion.

Icons come from Lucide (`lucide-react`), the set shadcn/ui uses. No other icon set, and no icon drawn by hand.

## Desktop rules

A web page inside a native window gives itself away in small ways. Each rule here removes one.

### Pointer and selection

- Buttons, tabs, rows and menus keep the normal arrow cursor. The pointing hand is for links to the web only. `cursor: text` is for text that can be edited. `cursor: grab` and the resize cursors are for things that are dragged.
- Text in the sidebar, the titlebar, toolbars, tabs, the status bar and on buttons cannot be selected. Content can: what the person wrote, what they would want to copy, anything in a table of their data.
- Pictures and links do not drag out as ghosts.
- The right-click menu is the program's own or nothing, except in a text field, where the system's cut, copy and paste menu is right.

### The window

- The titlebar is the program's own, and it has `data-tauri-drag-region`, so the window can be dragged by it and double-clicking it fills the screen. Text and space in the titlebar drag; buttons in it do not.
- On Windows the minimise, maximise and close buttons are at the right, about 46 by 34, and close turns red under the pointer.
- On macOS, with an overlay titlebar, the left 78 pixels are left clear for the red, yellow and green buttons, and the program draws no window buttons of its own.
- A screen that takes the whole window (a session, the first-run screen) still has a titlebar to drag by.
- Only the main content area scrolls. The window never scrolls as a whole: the titlebar, the sidebar's foot and the status bar stay where they are.
- No rubber-band overscroll. Scrollbars are thin and take their colour from the theme.
- Every program works and looks clean down to 400px wide. Its minimum window width is 400px or less. At 400px nothing is cut off, nothing overlaps and nothing scrolls sideways. That covers every screen and every dialog.
- Every window command the page calls has its permission in `src-tauri/capabilities`. A refused call fails without a word, so a missing one is a button that does nothing. Closing calls `destroy`: `core:window:allow-destroy` goes with `core:window:allow-close`.

### Closing and the tray

- A program that carries on with its window put away (a clock, a timer, a watch) keeps an icon in the tray, beside the system clock. A click on it brings the window back. Its menu has Show and Quit.
- Put away, the window is minimised, so it stays on the taskbar too, and a click there brings it back.
- A close that comes from outside the window, Close window in the taskbar's menu or Quit in the tray's, always quits. The program never answers it by putting the window away again. Anything running is kept in its file first.
- The window's own close button may put it away while something runs, and closes the program when nothing does.

### The sidebar

- It can be dragged wider and narrower by its edge, between a least and a most width. Double-clicking the edge puts it back to its usual width.
- It can be collapsed. Ctrl+B (Cmd+B on macOS) toggles it, and there is a button for it.
- Its width and whether it is collapsed are remembered between runs.
- The edge can be moved from the keyboard as well: it takes the focus, and the arrow keys move it.
- A program whose window is meant to be narrower than 640px has no sidebar. Its views are a row of tabs under the titlebar, switched with the number keys.

### Density

Tighter than a website. Measured, not guessed:

| Thing | Size |
| --- | --- |
| Interface text | 13px |
| A row, a button, an input | 28px high |
| Titlebar | 34px |
| Status bar | 24px |
| Spacing | Multiples of 4px: 4, 8, 12, 16, 24, 32 |
| Corner radius | 4px on controls, 6px on panels |

No shadows on flat chrome. A hairline tells two things apart.

### The status bar

- Status bar items never overflow or wrap.
- A long value, such as a model name or a path, is shortened with an ellipsis. Under the pointer it shows in full.
- When there is no room, the least important item is hidden first.

### Buttons

- A row of actions on a card, a line or a toolbar is icons, not words, so a narrow window stays calm. Each icon button has its name for a screen reader (`aria-label`) and, under the pointer, its name with its key: "Pause (Space)".
- Icons are Lucide at 16px, in the text colour. One icon means one thing in every program: a check is Done, a flag is Give up, a pencil is Edit, a bin is Delete.
- Words stay where an icon would be a guess: the buttons of a dialog (Cancel, Save, Quit), and answers to a question.
- An icon button is as tall as any button, and square.

### Keyboard

- Everything can be done from the keyboard. That is one of the promises above, not a nicety.
- Up, Down, `J` and `K` walk a screen's controls in order. Left and Right are left to the control: they move a slider and flip a switch.
- A text field that walking reaches is resting. It shows its value but takes no typing, and `J` and `K` step on through it. Enter starts typing in it. Letters, deletion and paste leave a resting value alone. Clicking a field or using Tab to focus it starts editing at once. A number field never takes `J` or `K`, so they always step.
- After Tab has moved the focus out of the walked part, `J` or `K` first brings the focus back to the control that last had it there. The next press steps on as usual.
- The focus is never lost. When the focused control disappears or is disabled, the focus moves to the control that took its place.
- A key that types a letter is never a shortcut where something is being typed. There, shortcuts are keys that type nothing: a function key, an arrow, or a letter with Ctrl.
- Where a window has a list on one side and what is chosen on the other (a sidebar and a pane, the sections of Settings and a section), it is walked the same way everywhere: up and down move along the list, Right or Enter steps into what is chosen, and Esc steps back out one level at a time. Esc at the outermost level closes a panel.
- One key always leads back to a known place, for when it is no longer clear where the keyboard is (`/` goes to Today in Type Card).
- Every key is listed in one place the person can open from anywhere, with F1.
- The focus ring shows for the keyboard and not for the mouse (`:focus-visible`). It is never removed without a replacement.
- A dialog takes the keyboard while it is open. Escape closes it and the focus goes back to where it was.
- Something that cannot be undone asks first, with the focus on Cancel.
- The browser's own keys do not leak through in a release build: reload, find in page, print, view source, caret browsing.

The keys every program has, so a hand that knows one program knows them all (Cmd for Ctrl on macOS):

| Key | Does |
| --- | --- |
| Ctrl+K | Find: one box that goes to every place and runs every action, by name |
| Ctrl+, | Settings |
| Ctrl+B | Shows or hides the sidebar, where there is one |
| Ctrl+=, Ctrl+-, Ctrl+0 | Zoom the whole window in, out, and back |
| F1 | Every key |
| Ctrl+Q | Quit |

### Settings

- Settings is one click away from every screen with the titlebar: a gear beside Find, with its key (Ctrl+,) under the pointer.
- Every setting can be searched for. A person who knows what they want to change never has to know which section it is in.
- The search sits at the top of the list of sections. Ctrl+F (Cmd+F on macOS) puts the focus in it from anywhere in Settings, and Up from the first section reaches it as well. Down goes back to the sections, Enter steps into the first setting found, and Esc empties it, then closes the panel. Settings still opens on its sections, so J and K walk them at once.
- It finds a setting by any word in its name, in the line under it or in its section's name, and by other words a person might use: "color" for colour, "mute" for sound. Every word typed must be found.
- What it finds is shown as itself, grouped under the names of its sections, so it can be changed right there. The list of sections shows how many each has, and steps back the ones with none.
- A search that finds nothing says so, with the words that were typed.
- A setting is searchable the moment it exists: the search reads the same name and line the panel shows. There is no second list to keep up to date.

### Motion

A program should feel alive. When something changes state, it moves to the new state instead of jumping there. `emil-design-eng` has the rules for how. The ones that matter most on the desktop:

- **Animate state changes.** A button's hover, press and disabled states, a switch, a checkbox, the chosen tab and a panel opening: each moves or fades to its new state. When a property changes because of something the person did, reach for a transition first.
- **The keyboard never waits.** What a key press shows is there on the next frame: a tab's content, the command palette, the sidebar, a row stepped to with `J` or `K`. Only the marker that shows the choice may glide after it, such as the line under the chosen tab or a switch's knob. It takes 150ms or less, as a transition, so a fast hand turns it around midway and is never held up.
- **Know which was used last.** An attribute on the root says whether the keyboard or the pointer acted last (`data-input`, set in `desktop.ts`). Motion that is only for the pointer, such as a panel the mouse opened easing in, is scoped to `[data-input='pointer']`, so the same thing opened from the keyboard is simply there. A hover is the pointer already: what a hover shows, such as a row's buttons, may fade in on `:hover` alone, while the same buttons shown by `:focus-within` appear at once.
- **Short and quiet.** Press, hover and colour take 100–150ms. A marker that slides takes 150ms. Something opened with the mouse (a panel, a menu, a dialog) eases in under 200ms. Use the theme's strong `--ease-out`, and `--ease-in-out` for something that moves while on screen. Name each property: never `transition: all`, nor Tailwind's `transition-all`.
- **A panel that is drawn only while it is open goes at once when it closes.** Most are closed from the keyboard, where at once is right, and a fade out would mean keeping every panel drawn after it closed. Something that stays drawn when closed (a drawer, a toast) may leave, a little faster than it came.
- **Animate `transform`, `opacity` and colour.** Never width, height, top, left, margin or padding. To glide a marker, keep one element and move it with `translateX` to the choice and `scaleX` to its width. To stretch something, scale it.
- **Something that appears from `display: none` fades in from `@starting-style`.** It has no earlier frame to fade from otherwise.
- **Use transitions for anything that can be toggled**, so it turns around from where it is. Keyframes are for moments that play once.
- **A button answers a press at once:** a slight scale down while held, about 0.96, and back on release.
- **A theme change lands on one frame.** Transitions stop while the new colours go on and start again two frames later, so no button fades from the old theme on its own.
- **Keep loud motion rare.** Save it for moments like a bet won or a project finished. Whatever the person does dozens of times a day stays quiet.
- **With reduced motion asked for**, movement goes and fades stay: colours still fade, knobs and lines jump. Every end state is the same either way.

### Words

- Sentence case. Plain verbs. A button says what it does, in words or, for an icon, in its name under the pointer.
- An error says what happened and what to do about it, next to where it happened.
- An empty screen says what would fill it.
- No sentences of help on a working screen. Help has a place of its own.

## Before calling a screen done

- [ ] No literal colour outside the theme. Looks right in the brand theme and in the light theme.
- [ ] No font family outside the font tokens. Titles fit in every font theme.
- [ ] No pointing hand on a button. Chrome text does not select. Content text does.
- [ ] The window drags by the titlebar. Nothing but the content area scrolls.
- [ ] The screen can be used from start to finish with the mouse unplugged. `J` and `K` walk it.
- [ ] At 400px, with a 60-character model name and vault path, nothing is cut off, overlaps or scrolls sideways, on any screen or dialog.
- [ ] The status bar never overflows or wraps at 400px with that model name and vault path. Long values end in an ellipsis and show in full under the pointer.
- [ ] Every action has a key, and the key is in the list of keys.
- [ ] Every setting can be found by searching Settings for a word a person would use for it.
- [ ] Every icon button has a name, and shows it with its key under the pointer.
- [ ] The program quits from Close window in the taskbar and from Quit in the tray, with something running.
- [ ] Every control is a shadcn/ui component, changed to follow these rules.
- [ ] `npm test` passes, and `npm run kit` finds nothing new in the kit.
- [ ] No kit copy was edited here, and nothing the kit already has was built again.
- [ ] Every state change moves or fades to its new state: hover, press, switches, the chosen tab, panels the mouse opens. Nothing a key press shows waits for an animation. Nothing moves with reduced motion on.
- [ ] No request leaves the machine.
- [ ] `web-design-guidelines` has been run over the files that changed.
