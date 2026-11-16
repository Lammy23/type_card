# This folder is a Type Card vault

Type Card is a desktop app for spaced repetition where every answer is typed. This folder is one person's vault: the sets they study, and their progress.

## What is here

- **Sets.** Every folder directly inside this one that has a `deck.json` is a set, which is what Anki calls a deck. A set is plain files: `deck.json`, usually `items.json`, and any pictures it shows.
- **`.typecard/`** belongs to the app. It holds the person's study history (`progress.db`), a checker (`typecard.mjs`) and the JSON Schemas for a set's files. Read what you like there. Do not change or delete anything in it.
- **`.claude/skills/typecard-set/`** is the skill for making and changing sets: `SKILL.md` for how, `format.md` for every field, and two worked examples.

## Making or changing a set

Read `.claude/skills/typecard-set/SKILL.md` first and follow it. Claude Code loads it by itself when it is needed. Any other agent should open it now.

Check every set you write or change before you say it is done:

```
node .typecard/typecard.mjs check <set-folder>
```

If `node` is not found, use the `check_set` tool of the vault's MCP server, `typecard`, if you have it. It runs the same checker. If you have neither, read `.claude/skills/typecard-set/format.md` against your files line by line, and say that the checker was not run.

An app that cannot open a folder or run a command, such as LM Studio or Claude Desktop, reaches the same vault through that MCP server. Its tools list, read, check and write sets and read the person's progress. The lines that connect an app to it are in Type Card's Settings, under MCP server. They start it with the Node that comes with Type Card, so it runs where `node` is not found.

## Rules of the vault

- **A new or changed set waits to be checked.** The app watches this folder and shows a set as soon as its files are written. The person then reads every item in a table and approves the set before they can study it. Say that a set is ready to be checked, not that it is ready to study.
- **Never change an `id` that has been studied.** Progress is kept under the set's `id` and each item's `id`. Changing one orphans the history behind it.
- **Leave the sets that came with the app as they are:** {{examples}}. The app replaces their files when it has a newer copy. To make a changed version of one, copy its folder under a new name and give the copy a new `id`.
- **Stay inside this folder,** and write sets only as folders directly inside it.

*Type Card wrote this file and keeps it up to date. If you change it, the app will leave your version alone.*
