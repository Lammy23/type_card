//! Reading and writing a vault: a folder the person chooses, holding one
//! folder per set and a hidden `.typecard` folder for the app's own files.
//! Everything here is plain file work so it can be tested without a window.

use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};

/// The app's own folder inside a vault. Progress is kept here.
pub const APP_DIR: &str = ".typecard";

/// The files of one set, unparsed. The front end validates them.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeckFiles {
  /// The set's folder name inside the vault.
  pub folder: String,
  /// The folder's full path, for building image addresses.
  pub path: String,
  pub deck_json: String,
  pub items_json: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultContents {
  pub path: String,
  pub name: String,
  /// Where the progress database lives.
  pub database: String,
  pub decks: Vec<DeckFiles>,
  /// One message for each set folder that could not be read.
  pub problems: Vec<String>,
}

/// Make a new vault folder called `name` inside `parent`.
pub fn create(parent: &Path, name: &str) -> Result<PathBuf, String> {
  let name = name.trim();
  if name.is_empty() {
    return Err("Give the vault a name.".into());
  }
  if !is_folder_name(name) {
    return Err(format!("\"{name}\" cannot be used as a folder name."));
  }
  if !parent.is_dir() {
    return Err(format!("{} is not a folder.", parent.display()));
  }

  let vault = parent.join(name);
  if vault.exists() {
    let is_vault = vault.join(APP_DIR).is_dir();
    let is_empty = vault.is_dir() && fs::read_dir(&vault).map_err(describe)?.next().is_none();
    if !is_vault && !is_empty {
      return Err(format!("{} already exists and is not empty.", vault.display()));
    }
  }
  fs::create_dir_all(vault.join(APP_DIR)).map_err(describe)?;
  Ok(vault)
}

/// Whether `name` can be one folder's name on every system the app runs on:
/// not hidden, no characters Windows refuses, no trailing dot.
pub fn is_folder_name(name: &str) -> bool {
  !name.is_empty() && name.trim() == name && !name.starts_with('.') && !name.ends_with('.') && !name.chars().any(|c| r#"\/:*?"<>|"#.contains(c) || c.is_control())
}

/// Read every set in the vault. Any folder can be opened as a vault: the
/// `.typecard` folder is added if it is not there yet.
pub fn open(vault: &Path) -> Result<VaultContents, String> {
  if !vault.is_dir() {
    return Err(format!("{} is not a folder.", vault.display()));
  }
  fs::create_dir_all(vault.join(APP_DIR)).map_err(describe)?;

  let mut folders: Vec<PathBuf> = fs::read_dir(vault)
    .map_err(describe)?
    .filter_map(|entry| entry.ok().map(|e| e.path()))
    .filter(|path| path.is_dir() && !file_name(path).starts_with('.') && path.join("deck.json").is_file())
    .collect();
  folders.sort();

  let mut decks = Vec::new();
  let mut problems = Vec::new();
  for folder in folders {
    let name = file_name(&folder);
    match read_deck(&folder) {
      Ok((deck_json, items_json)) => decks.push(DeckFiles { folder: name, path: display(&folder), deck_json, items_json }),
      Err(error) => problems.push(format!("{name}: {error}")),
    }
  }

  Ok(VaultContents {
    path: display(vault),
    name: file_name(vault),
    database: display(&vault.join(APP_DIR).join("progress.db")),
    decks,
    problems,
  })
}

/// Write a file inside the vault, creating its folders. Used to put the
/// example sets into a vault and to save a set edited in the app. The
/// contents are bytes and are written as they come, so a picture or a 3D
/// scene arrives intact as well as a JSON file. The file is written whole
/// under another name and then moved into place, so neither the app nor a
/// sync tool ever reads half of one.
pub fn write_file(vault: &Path, relative: &str, contents: impl AsRef<[u8]>) -> Result<(), String> {
  let target = resolve_inside(vault, relative)?;
  if let Some(parent) = target.parent() {
    fs::create_dir_all(parent).map_err(describe)?;
  }
  let mut partial = target.clone().into_os_string();
  partial.push(".tmp");
  let partial = PathBuf::from(partial);
  fs::write(&partial, contents).map_err(describe)?;
  fs::rename(&partial, &target).map_err(|error| {
    let _ = fs::remove_file(&partial);
    describe(error)
  })
}

/// Copy a file from anywhere on the machine to a place inside the vault,
/// such as a picture the person picked for a set.
pub fn import_file(vault: &Path, source: &Path, relative: &str) -> Result<(), String> {
  if !source.is_file() {
    return Err(format!("{} is not a file.", source.display()));
  }
  let contents = fs::read(source).map_err(describe)?;
  write_file(vault, relative, contents)
}

/// Read a text file inside the vault. `None` when there is no such file.
/// Used for the files the app keeps up to date there for agents.
pub fn read_text(vault: &Path, relative: &str) -> Result<Option<String>, String> {
  let target = resolve_inside(vault, relative)?;
  if !target.is_file() {
    return Ok(None);
  }
  fs::read_to_string(&target).map(Some).map_err(describe)
}

/// The folder of one set, checked: a single folder name directly inside the
/// vault, not the app's own folder, and holding a deck.json. Anything else is
/// refused, so a mistake can never point a removal at the wrong folder.
pub fn deck_folder(vault: &Path, folder: &str) -> Result<PathBuf, String> {
  let single = Path::new(folder).components().count() == 1 && !folder.starts_with('.');
  let target = if single { resolve_inside(vault, folder)? } else { PathBuf::new() };
  if !single || !target.join("deck.json").is_file() {
    return Err(format!("\"{folder}\" is not a set in this vault."));
  }
  Ok(target)
}

/// Move a set's folder to the Recycle Bin, from where it can be put back.
pub fn remove_deck(vault: &Path, folder: &str) -> Result<(), String> {
  let target = deck_folder(vault, folder)?;
  trash::delete(&target).map_err(|error| error.to_string())
}

/// Join `relative` onto the vault, refusing anything that could land outside it.
pub fn resolve_inside(vault: &Path, relative: &str) -> Result<PathBuf, String> {
  let path = Path::new(relative);
  let mut target = vault.to_path_buf();
  let mut parts = 0;
  for component in path.components() {
    match component {
      Component::Normal(part) => {
        target.push(part);
        parts += 1;
      }
      Component::CurDir => {}
      _ => return Err(format!("\"{relative}\" is not a path inside the vault.")),
    }
  }
  if parts == 0 {
    return Err(format!("\"{relative}\" is not a path inside the vault."));
  }
  Ok(target)
}

fn read_deck(folder: &Path) -> Result<(String, Option<String>), String> {
  let deck_json = fs::read_to_string(folder.join("deck.json")).map_err(describe)?;
  let items = folder.join("items.json");
  let items_json = if items.is_file() { Some(fs::read_to_string(items).map_err(describe)?) } else { None };
  Ok((deck_json, items_json))
}

fn file_name(path: &Path) -> String {
  path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default()
}

fn display(path: &Path) -> String {
  path.to_string_lossy().into_owned()
}

fn describe(error: std::io::Error) -> String {
  error.to_string()
}

#[cfg(test)]
mod tests {
  use super::*;
  use tempfile::tempdir;

  #[test]
  fn creates_a_vault_with_its_app_folder() {
    let parent = tempdir().unwrap();
    let vault = create(parent.path(), "  My Cards ").unwrap();
    assert_eq!(vault, parent.path().join("My Cards"));
    assert!(vault.join(APP_DIR).is_dir());
  }

  #[test]
  fn refuses_names_that_are_not_one_folder() {
    let parent = tempdir().unwrap();
    for name in ["", "  ", "a/b", "a\\b", "..", ".hidden", "what?", "trailing."] {
      assert!(create(parent.path(), name).is_err(), "{name:?} should be refused");
    }
  }

  #[test]
  fn refuses_a_folder_that_already_holds_something_else() {
    let parent = tempdir().unwrap();
    let taken = parent.path().join("Taken");
    fs::create_dir(&taken).unwrap();
    fs::write(taken.join("notes.txt"), "mine").unwrap();
    let error = create(parent.path(), "Taken").unwrap_err();
    assert!(error.contains("not empty"), "{error}");
  }

  #[test]
  fn accepts_an_empty_folder_or_an_existing_vault() {
    let parent = tempdir().unwrap();
    fs::create_dir(parent.path().join("Empty")).unwrap();
    assert!(create(parent.path(), "Empty").is_ok());
    assert!(create(parent.path(), "Empty").is_ok());
  }

  #[test]
  fn opens_a_vault_and_reads_its_sets_in_order() {
    let vault = tempdir().unwrap();
    write_file(vault.path(), "flags/deck.json", "{\"id\":\"flags\"}").unwrap();
    write_file(vault.path(), "flags/items.json", "[]").unwrap();
    write_file(vault.path(), "flags/img/jp.svg", "<svg/>").unwrap();
    write_file(vault.path(), "a-tables/deck.json", "{\"id\":\"tables\"}").unwrap();
    fs::create_dir(vault.path().join("not-a-set")).unwrap();
    write_file(vault.path(), ".hidden/deck.json", "{}").unwrap();

    let contents = open(vault.path()).unwrap();
    let folders: Vec<&str> = contents.decks.iter().map(|deck| deck.folder.as_str()).collect();
    assert_eq!(folders, ["a-tables", "flags"]);
    assert_eq!(contents.decks[0].items_json, None);
    assert_eq!(contents.decks[1].items_json.as_deref(), Some("[]"));
    assert_eq!(contents.decks[1].deck_json, "{\"id\":\"flags\"}");
    assert!(contents.database.ends_with("progress.db"));
    assert!(vault.path().join(APP_DIR).is_dir());
    assert!(contents.problems.is_empty());
  }

  #[test]
  fn opening_something_that_is_not_a_folder_fails() {
    let vault = tempdir().unwrap();
    assert!(open(&vault.path().join("missing")).is_err());
  }

  #[test]
  fn writes_bytes_that_are_not_text_unchanged() {
    let vault = tempdir().unwrap();
    // The start of a GLB, then every byte value. As text, most of these would be mangled.
    let mut scene = [b"glTF".as_slice(), &[2, 0, 0, 0]].concat();
    scene.extend(0..=255u8);
    write_file(vault.path(), "skull/scene.glb", &scene).unwrap();
    assert_eq!(fs::read(vault.path().join("skull").join("scene.glb")).unwrap(), scene);
  }

  #[test]
  fn reads_text_it_wrote_and_nothing_outside_the_vault() {
    let vault = tempdir().unwrap();
    write_file(vault.path(), ".claude/skills/typecard-set/SKILL.md", "How to make a set.\n").unwrap();
    assert_eq!(read_text(vault.path(), ".claude/skills/typecard-set/SKILL.md").unwrap().as_deref(), Some("How to make a set.\n"));
    assert_eq!(read_text(vault.path(), "AGENTS.md").unwrap(), None);
    // A folder is not a file.
    assert_eq!(read_text(vault.path(), ".claude").unwrap(), None);
    assert!(read_text(vault.path(), "../secrets.txt").is_err());
  }

  #[test]
  fn only_names_a_set_folder_for_removal() {
    let vault = tempdir().unwrap();
    write_file(vault.path(), "flags/deck.json", "{}").unwrap();
    write_file(vault.path(), "notes/readme.txt", "mine").unwrap();
    assert_eq!(deck_folder(vault.path(), "flags").unwrap(), vault.path().join("flags"));
    for bad in ["notes", "missing", "", ".", "..", ".typecard", "flags/..", "../flags", "flags/deck.json", r"C:\flags"] {
      assert!(deck_folder(vault.path(), bad).is_err(), "{bad:?} should be refused");
    }
  }

  #[test]
  fn keeps_writes_inside_the_vault() {
    let vault = tempdir().unwrap();
    for bad in ["../escape.txt", "flags/../../escape.txt", "/etc/passwd", "C:\\Windows\\x", "", "."] {
      assert!(write_file(vault.path(), bad, "x").is_err(), "{bad:?} should be refused");
    }
    assert!(write_file(vault.path(), "./flags/img/a.svg", "x").is_ok());
    assert!(vault.path().join("flags").join("img").join("a.svg").is_file());
  }

  #[test]
  fn writes_a_file_whole_and_leaves_nothing_beside_it() {
    let vault = tempdir().unwrap();
    write_file(vault.path(), "gases/items.json", "[1]").unwrap();
    write_file(vault.path(), "gases/items.json", "[1, 2]").unwrap();
    assert_eq!(fs::read_to_string(vault.path().join("gases/items.json")).unwrap(), "[1, 2]");
    let names: Vec<_> = fs::read_dir(vault.path().join("gases")).unwrap().map(|entry| entry.unwrap().file_name()).collect();
    assert_eq!(names, ["items.json"]);
  }

  #[test]
  fn copies_a_picked_file_into_a_set_and_nothing_outside_the_vault() {
    let vault = tempdir().unwrap();
    let elsewhere = tempdir().unwrap();
    let picture = elsewhere.path().join("Ontario Flag.png");
    fs::write(&picture, [137, 80, 78, 71]).unwrap();

    import_file(vault.path(), &picture, "canada/img/ontario-flag.png").unwrap();
    assert_eq!(fs::read(vault.path().join("canada/img/ontario-flag.png")).unwrap(), [137, 80, 78, 71]);

    assert!(import_file(vault.path(), &picture, "../outside.png").is_err());
    assert!(import_file(vault.path(), &elsewhere.path().join("missing.png"), "canada/img/x.png").is_err());
  }
}
