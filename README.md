# Type Card

Spaced repetition where every answer is typed.

Type Card shows you something (a flag, a formula, a bone lit up on a 3D skull, a word) and you type its name. There is no "show answer" button and no grading yourself: what you typed is the grade. It is a desktop app built with Tauri and React. Your sets and your progress live in one folder of plain files that you choose, called a vault, the way Obsidian keeps notes.

- [Run it](#run-it)
- [How studying works](#how-studying-works)
- [The window](#the-window)
- [How an answer is judged](#how-an-answer-is-judged)
- [Sets](#sets)
- [Making sets with an agent](#making-sets-with-an-agent)
- [Changing a set in the app](#changing-a-set-in-the-app)
- [The vault](#the-vault)
- [Settings](#settings)
- [Keys](#keys)
- [Command line](#command-line)
- [Working on the app](#working-on-the-app)
- [Not built yet](#not-built-yet)
- [Licence](#licence)

## Run it

You need Node 24 or later and Rust 1.90 or later. It has only been built and run on Windows 11.

```bash
npm install
```

```bash
npm run tauri dev
```

The first start asks you to create a vault or open a folder as one. A new vault gets the example sets.

`npm run tauri build` should make an installer with Tauri's bundler. That has not been tried in this repository yet.

`npm run dev` runs the app in a browser at `http://localhost:1420` without the desktop shell. That is a preview: it has the example sets only, keeps progress in the browser's storage, and cannot open a folder or change a set's files.

## How studying works

There are four ways to study a set. All of them are typing.

| | What it is | What it does to the schedule |
| --- | --- | --- |
| **Lesson** | The next few new items, in three rounds: **Copy** (the answer is shown, type it), **Cue** (the first letter and a clue), **Recall** (nothing but the prompt). | Only the Recall round is graded. |
| **Review** | Every item that is due, in Recall. From Today it mixes all sets. From a set it is that set alone. | Graded. |
| **Pre-test** | New items asked cold, before any lesson. | A clean answer is graded Easy and the item never needs a lesson. A miss shows the answer once and leaves the item new. |
| **Speedrun** | The whole set in Recall, once through, against the clock. A miss adds 10 seconds. | The first Recall of an item that day still sets its grade, so a speedrun doubles as that day's reviews. |

The rules behind them:

- **The grade comes from what you typed.** Clean is Good. A near-miss spelling is Hard. Wrong, blank or another item's answer is Again. A clean answer after a miss in Cue the same day is capped at Hard.
- **One grade per item per day.** The first Recall attempt of the day counts. Anything after it that day is practice.
- **After a miss the answer is shown and you retype it.** In a lesson or a review the card comes back after two others. In a speedrun it does not.
- **Speed never affects a grade.**
- **Scheduling is FSRS** (the `ts-fsrs` library) with its default parameters and a target of 90% recall.
- **New items are limited to 16 a day** across all sets, or to the number you set in Settings. Past that, another lesson is still offered but is no longer the default.
- **A lesson is 8 new items** unless the set or you say otherwise. A lesson left part-way is kept and resumed on the same card, even after a restart.
- **A study day starts at 04:00**, so a session that runs past midnight stays in one day.
- **Learned** means graded at least once. **Mastered** means the interval has passed 21 days.

During play: `Esc` leaves, `←` looks back at cards already done (read-only), `End` or typing returns to the question, and `Ctrl+M` opens the card for editing. A 3D model sways slowly so its depth shows, and can be dragged to turn it. After a sitting a summary shows the time, accuracy, and each item's grade and next review.

## The window

Everything except play sits in one frame. The window has no titlebar of the system's: the bar along the top is the app's own, and the window is dragged by it.

- **The bar.** The button that shows or hides the sidebar, the app's name, the box to go anywhere, and at the right the window's minimise, maximise and close buttons.
- **Sidebar.** Today, then every set. A number is how many items are due. An orange "check" means the set has items waiting for you to approve. Drag its right edge to make it wider or narrower (double-click the edge to put it back), or put the focus on the edge and use the arrow keys. `Ctrl+B` hides it and shows it. Its width is remembered.
- **Today.** What there is to do, in order: reviews due, lessons left part-way, sets to check, new lessons. Offers from the app (new example sets, a newer copy of one, the files for agents) and problems (a set that could not be read) show at the top.
- **A set.** Its name, one line of facts, and one filled button for the next thing to do. Its tabs:
  - **Overview:** a cell for every item, coloured by its chance of recall today; the most mixed-up pairs; speedrun times; lesson size, order of new items, Reset progress and Delete set.
  - **Mastery:** every item with its recall chance, next review and interval.
  - **Mix-ups:** each pair you have confused, how often, and which way round.
  - **Items:** the set's items as a table you can change. See [Changing a set in the app](#changing-a-set-in-the-app).
  - **Answers:** each item's other accepted answers, with a switch for each.
  - **Check:** only while something waits to be approved.
- **Command palette.** `Ctrl+P`, or the box in the middle of the bar. Type a few letters of a set or an action. Every action of the frame is in it, with its key where it has one.
- **Status bar.** The vault, what is due, new items learned today, sound, and the compact window.
- **Play** takes the whole window, under one thin bar, which is the window's bar while a session lasts.
- **Only the content scrolls.** The bar, the sidebar and the status bar stay where they are.
- **A narrow window** hides the sidebar. The compact window (`F3`) is a small window that stays on top, for typing beside a video.

Removing a set moves its folder to the Recycle Bin and keeps its progress. Resetting progress erases every attempt on the set and cannot be undone.

## How an answer is judged

- **The first answer is the one that is taught.** Every other answer a set lists is accepted too, and each can be turned off for yourself on the Answers tab.
- **Only letters and digits count** unless the set turns that off (`fold`). Case, accents, punctuation and spaces are ignored, so `cote divoire` is accepted for Côte d'Ivoire.
- **Short spellings are accepted in every set:** St for Saint, Mt for Mount, & for and, and a leading The left out. Each can be switched off in Settings.
- **A right answer is accepted the moment its last letter is typed.** If it also begins a longer answer, as Niger begins Nigeria, it waits for Enter or a pause of 0.6 seconds. With auto-check off in Settings, every card waits for Enter.
- **Typing another item's answer is a mix-up.** The pair is recorded and shown on the Mix-ups tab. A set of numbers can ask for Enter first (`mixups: "enter"`), since one wrong digit often lands on another answer.
- **A near miss** is one wrong, missing, extra or swapped letter in an answer of 4 to 8 letters, or two in a longer one. Answers of 3 letters or fewer get none.
- **In Copy, and when retyping after a miss, a wrong key is blocked.**
- **Latin typing only.** Scripts that need an input method are not supported.

## Sets

A set is what Anki calls a deck: a folder directly inside the vault with a `deck.json`, usually an `items.json`, and any pictures or 3D scene it shows.

```
my-vault/
  noble-gases/
    deck.json     what the set is called and how it behaves
    items.json    the items, one on each line
    img/          pictures, if any
    scene.glb     one 3D scene, if the prompts are parts of a model
```

An item is what is shown and what must be typed:

```json
{"id":"He","answers":["helium"],"prompt":{"type":"text","src":"He"},"clue":"Greek helios, the sun","explain":"He is helium, first seen in the light of the sun."}
```

There are four kinds of prompt:

| Prompt | Shows |
| --- | --- |
| `text` | Words or symbols, on a card |
| `latex` | A formula, drawn with KaTeX, on a card |
| `image` | A picture from the set's folder, with no card around it |
| `model3d` | One or more parts of the set's 3D scene, lit up while the rest is shown faintly |

**Sets of records.** When each thing has several facts, such as a province with a name, a capital, a flag and a place on the map, the facts are written once as a record and `deck.json` lists the kinds of card to make from them. It is Anki's note and card types without the HTML templates. `fields` names each fact and says whether it is text, LaTeX or a picture. Each entry of `cards` shows one field and asks for another to be typed, and can carry a few words that say what is wanted (`ask`), such as "Capital". The app teaches one kind of card at a time, keeps cards from the same record apart in a session, and only counts a mix-up between cards of the same kind.

**Other things a set can say:** near twins to show side by side (`lookalikes`), new items in the set's order or at random (`newOrder`), lesson size, whether a near miss is Hard or Again, and for 3D how close the view comes and which parts it is fitted to. A set can also be built by a rule instead of a list: the times tables are.

The whole format, field by field, is in [docs/format.md](docs/format.md). It is generated from the app's own loader, as are the JSON Schemas in [schema/](schema).

### Example sets

A new vault gets these. Sets that arrive with a later version are offered to an existing vault, and one that is older than the app's copy is offered an update that keeps your progress.

| Set | Items | What it shows |
| --- | --- | --- |
| Bones of the body | 24 | 3D skeleton |
| Bones of the hand | 12 | 3D hand |
| Bones of the skull | 14 | 3D skull |
| Element symbols | 8 | Text |
| Flags of the world | 249 | Pictures: 195 countries, then 54 territories |
| Provinces and territories of Canada | 78 | A set of records: 13 records, 6 kinds of card |
| Solid shapes | 12 | 3D shapes, each shown on its own |
| Times tables | 361 | LaTeX, built by a rule, 2 × 2 to 20 × 20 |

The anatomy models come from Z-Anatomy (CC BY-SA 4.0), derived from BodyParts3D. The flags and the Canada pictures were converted from Anki decks, and their licences are not recorded here.

### Checking and approving

A set the app has not seen before is not taught straight away. Whoever wrote it, a person or an agent, may have got a fact wrong, and a typing app would drill it in. It opens on its **Check** tab: a table of every item, or every record, with its source line at the top. Nothing new from it is taught until you press Approve.

- Approval is kept per item. If a set's files change later, only the new and changed items wait, and its lessons wait with them. Reviews of what you already know carry on.
- The app's own example sets, and a change you make yourself in the app, need no approval.
- Enter goes as far as the Approve button and no further. Approving takes a second press.

The app watches the vault folder and reads its sets again about half a second after files stop changing. A lesson in play is never interrupted: the change waits until you leave it.

### Folders

Sets can be kept in folders in the sidebar, such as a folder called Chemistry for the chemistry sets. Drag a set onto a folder to put it there, or onto the rest of the list to take it out. From the keyboard, the set's menu has **Move to folder…**, which makes a new folder by its name or picks one there already.

- A folder is opened out and folded with a click, or with `→` and `←` on its line. `←` on a set in a folder goes up to the folder.
- Opening a folder shows its sets as Today does, with **Review** for what is due in them alone.
- A folder's menu has **Export folder…**, **Rename folder…**, **Import into this folder…** and **Remove folder, keep its sets**. Giving a folder the name of another puts the two together.
- Which folder a set is in is kept in the vault with the set's other choices, so it goes wherever the vault goes. Nothing moves on disk: every set is still a folder at the top of the vault, so agents and the MCP server find them as before. A folder is there while a set is in it. Which folders are folded is kept on this computer.

### Sharing a set

Right-click a set or a folder in the sidebar, or press `Shift+F10` or the menu key on it, for its menu. The same actions are in Go to or run (`Ctrl+P`).

- **Export…** saves the set as one `.typecard` file, to send to someone. It is a zip of the set's folder: its deck.json, items.json and pictures. Your progress is not in it, and neither are answers you changed or turned off in the app, which are kept in the vault.
- **Export folder…** saves every set in a folder as one `.typecard` file, with the folder's name in it. Importing it puts the sets in a folder of that name.
- **Import a set…** takes in a `.typecard` file, or a `.zip` of a set's folder, and the sets in it. A file of one set, including every one made before folders, comes in at the top of the list; **Import into this folder…** on a folder puts what comes in there. A single set opens on its Check tab, so a set from someone else is read before it is taught. If the vault already has a set with the same id, the app asks before it replaces it: the old files go to the Recycle Bin, and your progress on the set is kept.
- **Rename…** changes the name the app shows. The set's id, and so its progress, stay as they are.
- **Reset progress…** and **Delete…** ask first, as they do on the set's Overview. Delete moves the set's folder to the Recycle Bin.

## Making sets with an agent

A vault explains itself. A new one holds these files, an existing one is offered them on Today, and they can be added from Settings. The app keeps them up to date and leaves alone any you have changed.

| File | For |
| --- | --- |
| `AGENTS.md` | Any agent opened in the folder: what a vault is and its rules |
| `.claude/skills/typecard-set/` | The skill for making a set: `SKILL.md`, the format reference and two worked examples |
| `.typecard/typecard.mjs` | The checker and the MCP server as one file. It needs Node and nothing installed |
| `.typecard/schema/` | JSON Schemas for `deck.json` and `items.json` |

**An agent that can open a folder** (Claude Code, Cursor, Codex): open it in the vault and say what you want, such as "make a set of the noble gases". It writes the files, runs the checker, and the set appears in the app waiting to be checked. Claude Code reads `AGENTS.md` by itself only when neither the vault nor any folder above it has a `CLAUDE.md`. The skill loads either way.

**A chat app that cannot** (LM Studio, Claude Desktop): give it the vault's MCP server. Settings has an "MCP server" section with the lines to paste for the open vault. They look like this:

```json
{
  "mcpServers": {
    "typecard": {
      "command": "C:/Users/you/AppData/Local/Type Card/node/node.exe",
      "args": ["C:/path/to/vault/.typecard/typecard.mjs", "mcp", "C:/path/to/vault"]
    }
  }
}
```

The Windows installer carries its own Node, and `command` points at it, so the server starts on a computer that has never had Node installed. The copy is the Node that built the app: `npm run bundle-node` puts it in `src-tauri/node` before every build. Where the app has no Node of its own, such as on a Mac, `command` is plain `node`.

The server has seven tools:

| Tool | What it does |
| --- | --- |
| `get_format` | The format reference, which a chat app cannot read from the folder |
| `list_sets` | Every set, with how much of it is learned and due |
| `read_set` | A set's files as text |
| `check_set` | The checker's report on a set |
| `write_set` | Writes a set only if the app can use it. If not, nothing is written and the reply says what to fix. Pictures can be given as SVG text |
| `progress` | What is learned, mastered, due and new, by set or by item |
| `mixups` | The pairs you confuse |

Progress is read and never written: only typing changes the schedule. The server speaks both the MCP revisions that open with an `initialize` handshake and the 2026-07-28 revision that does not.

Two things here have not been tried end to end: a fresh agent given one sentence in a vault, and a chat app connected to the MCP server. The server is tested by a script that speaks the protocol to the real command.

## Changing a set in the app

- **The Items tab** is a table of the set's items: what is shown, what is typed, what else is accepted, the clue and the line after a miss. A set of records has a column for each field. Edit a cell, add a row, move it or remove it.
- **There is no Save button.** The draft is run through the app's loader and checker as it changes and written about half a second later if the set still loads. If it does not, nothing is written, the reason is listed and the row is marked, so the file on disk is always a set the app can open. A draft with something still to fix is lost if you leave the tab.
- **Several answers in one cell** are separated by semicolons.
- **An id** can be typed for a new row and is fixed once the row is saved. Progress is kept under ids.
- **Pictures:** a picture cell has a Choose or Change button that copies a file you pick into the set's `img` folder.
- **3D:** a row's parts are typed by mesh name, and its two views, while studying and in Recall, are picked from the six named views.
- **`Ctrl+M`** opens a page for one question: the card on screen, a card looked back at, or the row in focus on the Mastery tab.

Where an edit is kept depends on the set:

| Set | Items tab | `Ctrl+M` edits |
| --- | --- | --- |
| One you made | Edits its files, one item to a line, keeping fields the app does not read | Kept in the vault's database first, then written into the file once you are back in the frame |
| A set of records you made | Edits its files | Stay in the database, laid over the files |
| An example set | Read-only | Stay in the database |
| A set built by a rule | Nothing to edit | Stay in the database |

Answers you have turned off stay in the database for every set. That is a choice about how you study, not a fact about the item.

## The vault

```
my-vault/
  AGENTS.md                      for agents
  .claude/skills/typecard-set/   the skill
  .typecard/
    progress.db                  every attempt you have made, and your choices per set
    typecard.mjs                 the checker and MCP server
    schema/                      JSON Schemas
    kit.json                     which of these files the app wrote
  flags/  canada/  ...           one folder for each set
```

- **The attempt log is the only truth about progress.** Due dates, intervals and counts are all replayed from it when a vault opens.
- **Back up the whole folder.** A set is plain files. Progress is `progress.db`.
- **Do not put a vault you use on two machines in a synced folder yet.** Sets sync fine. Progress is a single SQLite file, and two devices writing one file is how folder sync loses data. Making progress safe to sync is planned and not built.
- **Do not change an `id` that has been studied.** Progress is kept under the set's id and each item's id.
- "Switch" at the top of the sidebar opens another vault.

## Settings

`Ctrl+,` opens them. Each takes effect at once. The panel is walked like the frame: `↑` `↓` or `K` `J` open the section above or below, `→` or `Enter` steps into it, `Esc` steps back out to the sections, and `Esc` again closes the panel.

Every setting can be searched for. `Ctrl+F`, or `↑` from the first section, puts the focus in the search above the sections. A setting is found by any word in its name, in the line under it, or in its section's name, and by other words for it: *color* finds the colours, *mute* finds the sounds. What is found is shown as itself, grouped by section, and can be changed there. `Enter` steps into the first setting found, `↓` goes back to the sections, and `Esc` empties the search, then closes the panel.

| Section | What is there |
| --- | --- |
| Typing | Auto-check; an on-screen keyboard that lights each key as it is pressed and, while the answer is on screen, the next one to press; the four short spellings |
| Sound | Key sounds; streak sounds, where each clean answer in a row sounds a step higher; how high the streak climbs |
| Pictures | How large pictures are drawn during play, Small to Largest |
| 3D models | How large models are drawn; how fast they sway, down to Still |
| Lessons | How many new items a day, from the usual 16 |
| Appearance | The theme (Lammy 10K, Paper or Slate), the fonts (Lammy 10K, Classic, Book or Mono), an accent colour of your own, and a button that puts all three back to the brand's |
| Shortcuts | The keys you can reassign |
| Agents | Whether the vault has the files for agents, and a button to add them |
| MCP server | The lines to paste into a chat app |
| Window | The compact window |
| About | The version, who made it, and what it does with your data: nothing |

## Keys

`F1` or `Ctrl+/` lists every key, from anywhere, with the keys of the place you are in first. In the frame `?` does the same.

In the frame:

| Key | Does |
| --- | --- |
| `Ctrl+P` or `Ctrl+K` | Command palette |
| `Ctrl+,` or `,` | Settings |
| `Ctrl+B` | Show or hide the sidebar |
| `↑` `↓` or `K` `J` | Walk the sidebar. Inside the pane they walk its controls |
| `→` or `Enter` | From the sidebar into the pane, onto its first control, which is the next thing to do. `Esc` steps back out |
| `/` | Back to Today, at the top of the sidebar, from wherever you are |
| `R` | Review everything due |
| `L` `P` `S` | Lesson, pre-test, speedrun for the open set |
| `G` `C` | The open set's Mastery tab, its Check tab |
| `1` to `6` | The open set's tabs |
| `F2` | Sound on or off |
| `F3` | Compact window |

During play:

| Key | Does |
| --- | --- |
| `Esc` | Leave. A lesson is kept, to resume later |
| `Ctrl+Q` | Quit. A lesson is dropped, and the next one starts afresh |
| `Enter` | Check the answer, or give up on it |
| `←` `→` | Look back at cards already done, and forward again |
| `End`, or typing | Back to the question |
| `Ctrl+M` | Edit the card on screen |
| `F2` `F3` | Sound, compact window |

On the summary, `Enter` takes the first button and `N` the second. The four play shortcuts (`Ctrl+M`, `←`, `→`, `End`) can be reassigned in Settings.

## Command line

In a vault, with Node and nothing else:

```bash
node .typecard/typecard.mjs check noble-gases
```

In this repository the same tool is `npm run typecard --`:

```bash
npm run typecard -- check decks
```

| Command | Does |
| --- | --- |
| `check [folder] [--json] [--strict]` | Checks a set, or every set in a vault. Exits 0 when nothing fails, 1 when something does, 2 when there was nothing to check. `--strict` counts warnings as failures |
| `format` | Prints the format reference |
| `schema deck` or `schema items` | Prints a JSON Schema |
| `mcp [vault]` | Serves a vault over MCP on standard input and output |

The checker reports an **error** when the app cannot use the set (bad JSON, a missing field, a missing picture, an SVG with no size, a 3D part that is not in the scene), a **warning** when something is probably a mistake (a misspelt field, no `source`, two cards that look alike, an answer listed twice), and a **note** for facts worth knowing. It cannot tell whether a fact is true.

## Working on the app

```bash
npm test
```

```bash
npm run typecheck
```

```bash
cd src-tauri && cargo test --lib
```

| Folder | Holds |
| --- | --- |
| `src/core` | The rules, with no UI: the loader, the format, the checker, matching, sessions, scheduling, editing a set's files |
| `src/app` | The screens: the frame, Today, a set's pane, play, the palette, settings |
| `src/renderers` | How each kind of prompt is drawn, including the 3D stage |
| `src/storage` | The attempt log, in SQLite or in memory |
| `src/vault` | Opening a vault on the desktop or in the browser preview, and the files for agents |
| `src/mcp` | The MCP protocol |
| `cli` | The command-line tool and the MCP tools |
| `src-tauri` | The desktop shell in Rust: reading and writing the vault, watching it for changes |
| `decks` | The example sets |
| `kit` | `AGENTS.md` and the skill, as they are written into a vault |
| `docs`, `schema` | The format reference and JSON Schemas, both generated |
| `tools` | Scripts that build the example sets and the generated files |
| `tests` | Broken sets the checker has to name the fault in |
| `design` | The mock the frame was built from |
| `.claude/skills` | The four skills that guide interface work: design direction, motion, a review, and the house rules |

- **The format is written down once**, in `src/core/format.ts`. After changing it, run `npm run format-docs` to regenerate `docs/format.md` and `schema/`. A test fails while they are out of date, and another holds the schema to the loader.
- **Colours are themes, and so are fonts.** A colour theme is an object in `src/theme.ts` with a value for each of fifteen names, and a font theme is one with three faces and how the display face is set. Adding either means adding an object; a new face also needs its package imported in `src/main.tsx`, since every face ships in the app. The names become CSS variables at the top of `src/app/styles.css`, with spacing and type beside them, and `src/app/frame.css` lays out the frame from them. A test fails if a colour is written anywhere else.
- **It is a desktop program.** Buttons keep the arrow cursor, the app's own words cannot be selected, the window is dragged by its bar and only the content scrolls. The rules are in `.claude/skills/lammy-10k/SKILL.md`, and `src/app/desktop.node.test.ts` holds the code to them.
- **Interface work follows four skills** in `.claude/skills`, which Claude Code picks up when it is opened here. `README.md` in that folder says where each came from.
- **A new screen** goes in the pane as `<main className="screen …" data-arrow-nav="focus">`. A new action goes in the palette's list in `src/app/App.tsx`. A test fails if a screen cannot be walked with `J` and `K`.
- **The example sets are built by scripts:** `tools/build-flags-deck.mjs` and `tools/build-canada-deck.mjs` from Anki decks in `anki_decks_playground/` (not in the repository), `tools/build-anatomy-decks.mjs` from the Z-Anatomy model, and `tools/build-solids-deck.mjs`.
- **The plans** are `plan.html` (the first version), `plan-next.html` (what came after, with a record of what was built and what was not) and `plan-3.html` (what comes now).

## Not built yet

- **Sync.** Progress that is safe in a synced folder: a log per device, merged on open.
- **Picking a 3D view by turning the model,** and a part by clicking it. Views are picked from a menu.
- **Editing a record from `Ctrl+M`.** The edit page changes one card of it, in the database.
- **Switching a kind of card off** for a set of records.
- **A walkthrough for first-time users.** The list of keys (`F1`) is the only help so far. It is planned last, in `plan-3.html`.
- **Image occlusion, a general Anki import, audio prompts, a hint key, fitting the scheduler to your own log, backup.** These are in the plan's Later list.
- **An installer.** `npm run tauri build` is untried.

## Licence

Type Card is made by Lammy 10K and is open source under the MIT licence: see `LICENSE`. That covers the code. The example sets carry the licences of where they came from, as [Sets](#sets) says.

It collects no data. Nothing you do in it is measured or sent anywhere, and it makes no connection to the internet. Your sets and your progress are files in your vault.
