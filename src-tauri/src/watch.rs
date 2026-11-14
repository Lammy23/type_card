//! Watching a vault for changes made outside the app, so that a set an agent
//! or an editor has just written shows up without a restart.

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::thread;
use std::time::Duration;

/// How long the folder has to be still before a burst of changes is reported.
/// A set arrives as many files, and reading it half-written would report
/// pictures as missing that are a moment away.
const QUIET: Duration = Duration::from_millis(500);

/// A vault being watched. Dropping it stops the watching.
pub struct VaultWatch {
  pub path: PathBuf,
  _watcher: RecommendedWatcher,
}

/// Whether a change at `path` could alter the vault's sets. The app's own
/// folder is left out, since the progress database in it changes with every
/// answer. So is any other folder whose name begins with a dot, and so is a
/// file that sits directly in the vault, which belongs to no set.
pub fn concerns_sets(vault: &Path, path: &Path) -> bool {
  let Ok(relative) = path.strip_prefix(vault) else {
    return false;
  };
  let mut parts = relative.components();
  let Some(first) = parts.next() else {
    return false;
  };
  if first.as_os_str().to_string_lossy().starts_with('.') {
    return false;
  }
  // Something directly in the vault counts unless it is a file: a folder
  // there may be a set arriving, and one that is gone may be a set removed.
  parts.next().is_some() || !path.is_file()
}

/// Call `on_change` once after each burst of changes to the vault's sets.
pub fn watch(vault: &Path, on_change: impl Fn() + Send + 'static) -> Result<VaultWatch, String> {
  let (changes, heard) = channel::<()>();
  let root = vault.to_path_buf();
  let mut watcher = notify::recommended_watcher(move |result: notify::Result<Event>| {
    let Ok(event) = result else { return };
    // Reading a file changes nothing.
    if matches!(event.kind, EventKind::Access(_)) {
      return;
    }
    if event.paths.iter().any(|path| concerns_sets(&root, path)) {
      let _ = changes.send(());
    }
  })
  .map_err(|error| error.to_string())?;
  watcher.watch(vault, RecursiveMode::Recursive).map_err(|error| error.to_string())?;

  // The thread ends by itself when the watcher is dropped, which closes the channel.
  thread::spawn(move || {
    while heard.recv().is_ok() {
      loop {
        match heard.recv_timeout(QUIET) {
          Ok(()) => continue,
          Err(RecvTimeoutError::Timeout) => break,
          Err(RecvTimeoutError::Disconnected) => return,
        }
      }
      on_change();
    }
  });

  Ok(VaultWatch { path: vault.to_path_buf(), _watcher: watcher })
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::fs;
  use std::sync::mpsc::Sender;
  use tempfile::tempdir;

  /// A watched vault, and a way to wait for its next report.
  fn watched(vault: &Path) -> (VaultWatch, impl Fn(u64) -> bool) {
    let (reports, seen) = channel::<()>();
    let reports: Sender<()> = reports;
    let watch = watch(vault, move || {
      let _ = reports.send(());
    })
    .unwrap();
    (watch, move |ms| seen.recv_timeout(Duration::from_millis(ms)).is_ok())
  }

  #[test]
  fn tells_changes_to_sets_from_everything_else() {
    let vault = tempdir().unwrap();
    let root = vault.path();
    fs::create_dir_all(root.join("flags").join("img")).unwrap();
    fs::create_dir_all(root.join(".typecard")).unwrap();
    fs::write(root.join("AGENTS.md"), "x").unwrap();

    assert!(concerns_sets(root, &root.join("flags").join("items.json")));
    assert!(concerns_sets(root, &root.join("flags").join("img").join("jp.svg")));
    // A folder directly in the vault, there or just removed.
    assert!(concerns_sets(root, &root.join("flags")));
    assert!(concerns_sets(root, &root.join("removed-set")));

    assert!(!concerns_sets(root, &root.join(".typecard").join("progress.db")));
    assert!(!concerns_sets(root, &root.join(".claude").join("skills").join("typecard-set").join("SKILL.md")));
    assert!(!concerns_sets(root, &root.join("AGENTS.md")));
    assert!(!concerns_sets(root, root));
    assert!(!concerns_sets(root, &root.parent().unwrap().join("elsewhere").join("deck.json")));
  }

  #[test]
  fn reports_a_new_set_once_however_many_files_it_has() {
    let vault = tempdir().unwrap();
    let (_watch, reported) = watched(vault.path());

    let set = vault.path().join("noble-gases");
    fs::create_dir_all(set.join("img")).unwrap();
    fs::write(set.join("deck.json"), "{}").unwrap();
    fs::write(set.join("items.json"), "[]").unwrap();
    for name in ["he", "ne", "ar"] {
      fs::write(set.join("img").join(format!("{name}.svg")), "<svg/>").unwrap();
    }

    assert!(reported(5000), "the new set was not reported");
    assert!(!reported(1200), "one burst of files was reported twice");
  }

  #[test]
  fn stays_quiet_about_the_apps_own_folder() {
    let vault = tempdir().unwrap();
    fs::create_dir_all(vault.path().join(".typecard")).unwrap();
    let (_watch, reported) = watched(vault.path());

    fs::write(vault.path().join(".typecard").join("progress.db"), "an answer was typed").unwrap();
    fs::write(vault.path().join("AGENTS.md"), "notes").unwrap();

    assert!(!reported(1500), "a change that touches no set was reported");
  }
}
