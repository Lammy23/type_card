# Type Card

Run these in PowerShell from this folder.

## Run

- Install: `npm.cmd install` (not `ci`: the app may be running from here).
- Browser preview with the example sets: `npm.cmd run dev`
- Desktop app. It reopens the last vault, which may be Lammy's, so start it with its own browser data and build folder:

```powershell
$env:WEBVIEW2_USER_DATA_FOLDER = "$PWD\src-tauri\target\agent\webview"
$env:CARGO_TARGET_DIR = "target/agent"
npm.cmd run tauri dev
```

Open only `_dev_vault`, never one of Lammy's vaults.

## Check

`npm.cmd run check`

## Release

Merging a ticket makes one: `finish-ticket` runs `npm version patch` and pushes the tag, and `.github/workflows/release.yml` builds the installer and publishes it.

## Never break

- Study history: never change the `id` of a set or an item.
- A new or changed set is not taught until the person approves it.
- No data collected. The app goes online only to check for updates (`src-tauri/src/update.rs`), and only when asked. The page itself cannot reach other computers.

## Not obvious

- `kit/` and `_dev_vault/AGENTS.md` are what the app writes into a vault, not instructions for this repo.
- After changing `src/core/format/format.ts`, run `npm.cmd run format-docs`.
- Check one set or a whole vault: `npm.cmd run typecard -- check "$PWD\_dev_vault"`
- The `kit` script is broken because the design kit moved. Leave it: Lammy is replacing the kit.
