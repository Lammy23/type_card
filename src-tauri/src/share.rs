//! Sharing a set as one file. The file is a zip of the set's folder, named
//! `<set name>.typecard`, so it can be sent to someone and opened in their
//! vault, or unzipped by hand. Progress is never in it: that stays in the
//! vault it was made in.

use serde::Serialize;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::vault::{APP_DIR, deck_folder, is_folder_name, resolve_inside};

/// The extension of a shared set.
pub const EXTENSION: &str = "typecard";

/// The most a shared set may hold once unpacked, so a broken file cannot fill the disk.
const MOST_BYTES: u64 = 1 << 30;

/// What a shared set file holds, read before anything is written.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SharedSet {
  /// The set's id, from its deck.json. A vault holds one set for each id.
  pub id: String,
  /// The set's name, as the app shows it.
  pub name: String,
  /// The folder it is unpacked into, unless one of that name is taken.
  pub folder: String,
}

/// Write a set's folder into one file at `target`. Hidden files, and files
/// half written by the app, are left out. The file is written whole under
/// another name and then moved into place.
pub fn export(vault: &Path, folder: &str, target: &Path) -> Result<(), String> {
  let source = deck_folder(vault, folder)?;
  if !has_extension(target, &[EXTENSION]) {
    return Err(format!("A set is saved as a .{EXTENSION} file."));
  }
  let mut files = Vec::new();
  collect(&source, "", &mut files)?;
  files.sort();

  let partial = with_suffix(target, ".tmp");
  let written = (|| -> Result<(), String> {
    let mut zip = ZipWriter::new(File::create(&partial).map_err(describe)?);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    for relative in &files {
      zip.start_file(format!("{folder}/{relative}"), options).map_err(|error| error.to_string())?;
      zip.write_all(&fs::read(source.join(relative)).map_err(describe)?).map_err(describe)?;
    }
    zip.finish().map_err(|error| error.to_string())?;
    Ok(())
  })();
  match written.and_then(|()| fs::rename(&partial, target).map_err(describe)) {
    Ok(()) => Ok(()),
    Err(error) => {
      let _ = fs::remove_file(&partial);
      Err(error)
    }
  }
}

/// Read which set a file holds, without writing anything.
pub fn inspect(source: &Path) -> Result<SharedSet, String> {
  let mut archive = open_archive(source)?;
  let prefix = layout(&mut archive, source)?;
  let deck_json = read_entry(&mut archive, &join(prefix.as_deref(), "deck.json"))?;
  let deck: serde_json::Value = serde_json::from_slice(&deck_json).map_err(|error| format!("The set's deck.json cannot be read: {error}."))?;
  let field = |key: &str| deck.get(key).and_then(|value| value.as_str()).map(str::trim).filter(|value| !value.is_empty()).map(str::to_owned);
  let id = field("id").ok_or("The set's deck.json has no id.")?;
  let name = field("name").unwrap_or_else(|| id.clone());
  let folder = prefix.filter(|top| is_folder_name(top)).or_else(|| Some(id.clone()).filter(|id| is_folder_name(id))).unwrap_or_else(|| "set".to_owned());
  Ok(SharedSet { id, name, folder })
}

/// Unpack a shared set into the vault and return the folder it is in.
/// `replace` names the folder of a set the vault already has with the same
/// id: it goes to the Recycle Bin and the new copy takes its folder. Without
/// it, the set gets a folder of its own, beside any of the same name.
pub fn import(vault: &Path, source: &Path, replace: Option<&str>) -> Result<String, String> {
  import_with(vault, source, replace, crate::vault::remove_deck)
}

/// `import`, with how a replaced set is taken away given, so tests can keep the Recycle Bin out of it.
fn import_with(vault: &Path, source: &Path, replace: Option<&str>, remove: impl Fn(&Path, &str) -> Result<(), String>) -> Result<String, String> {
  let set = inspect(source)?;
  let target = match replace {
    Some(folder) => {
      deck_folder(vault, folder)?;
      folder.to_owned()
    }
    None => free_folder(vault, &set.folder),
  };

  let mut archive = open_archive(source)?;
  let prefix = layout(&mut archive, source)?;
  // Unpacked in the app's own folder first and moved into place whole, so the
  // vault never shows half a set.
  let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|since| since.as_nanos()).unwrap_or_default();
  let staging = vault.join(APP_DIR).join(format!("import-{stamp}"));
  let unpacked = (|| -> Result<(), String> {
    fs::create_dir_all(&staging).map_err(describe)?;
    let mut total = 0u64;
    for index in 0..archive.len() {
      let mut file = archive.by_index(index).map_err(|error| error.to_string())?;
      if file.is_dir() {
        continue;
      }
      let Some(path) = file.enclosed_name().and_then(|path| clean(&path)) else { continue };
      let relative = match &prefix {
        Some(top) => match path.strip_prefix(&format!("{top}/")) {
          Some(inner) => inner.to_owned(),
          None => continue,
        },
        None => path,
      };
      let mut bytes = Vec::new();
      (&mut file).take(MOST_BYTES + 1).read_to_end(&mut bytes).map_err(describe)?;
      total += bytes.len() as u64;
      if total > MOST_BYTES {
        return Err("The set is larger than a set can be: over 1 GB once unpacked.".into());
      }
      let written = resolve_inside(&staging, &relative)?;
      if let Some(parent) = written.parent() {
        fs::create_dir_all(parent).map_err(describe)?;
      }
      fs::write(written, bytes).map_err(describe)?;
    }
    if !staging.join("deck.json").is_file() {
      return Err("The file holds no set: there is no deck.json in it.".into());
    }
    if let Some(folder) = replace {
      remove(vault, folder)?;
    }
    fs::rename(&staging, vault.join(&target)).map_err(describe)
  })();
  if let Err(error) = unpacked {
    let _ = fs::remove_dir_all(&staging);
    return Err(error);
  }
  Ok(target)
}

/// The folder holding the set inside the zip: none when deck.json is at the
/// top, or the one folder everything is in.
fn layout(archive: &mut ZipArchive<File>, source: &Path) -> Result<Option<String>, String> {
  let mut paths = Vec::new();
  for index in 0..archive.len() {
    let file = archive.by_index(index).map_err(|error| error.to_string())?;
    if !file.is_dir()
      && let Some(path) = file.enclosed_name().and_then(|path| clean(&path))
    {
      paths.push(path);
    }
  }
  if paths.iter().any(|path| path == "deck.json") {
    return Ok(None);
  }
  let tops: Vec<&str> = paths.iter().filter_map(|path| path.split_once('/').map(|(top, _)| top)).collect();
  if let Some(top) = tops.first()
    && tops.iter().all(|other| other == top)
    && paths.len() == tops.len()
    && paths.iter().any(|path| *path == format!("{top}/deck.json"))
  {
    return Ok(Some((*top).to_owned()));
  }
  Err(format!("{} holds no Type Card set: there is no deck.json in it.", name_of(source)))
}

/// A path inside the zip as plain parts joined by `/`, or None for one to
/// leave out: hidden files and folders, and what macOS adds to a zip.
fn clean(path: &Path) -> Option<String> {
  let mut parts = Vec::new();
  for component in path.components() {
    let Component::Normal(part) = component else { return None };
    let part = part.to_string_lossy();
    if part.starts_with('.') || part == "__MACOSX" {
      return None;
    }
    parts.push(part.into_owned());
  }
  (!parts.is_empty()).then(|| parts.join("/"))
}

fn read_entry(archive: &mut ZipArchive<File>, wanted: &str) -> Result<Vec<u8>, String> {
  for index in 0..archive.len() {
    let mut file = archive.by_index(index).map_err(|error| error.to_string())?;
    if file.enclosed_name().and_then(|path| clean(&path)).as_deref() == Some(wanted) {
      let mut bytes = Vec::new();
      (&mut file).take(MOST_BYTES).read_to_end(&mut bytes).map_err(describe)?;
      return Ok(bytes);
    }
  }
  Err(format!("There is no {wanted} in the file."))
}

fn open_archive(source: &Path) -> Result<ZipArchive<File>, String> {
  if !has_extension(source, &[EXTENSION, "zip"]) {
    return Err(format!("{} is not a set file: a set is a .{EXTENSION} or .zip file.", name_of(source)));
  }
  let file = File::open(source).map_err(describe)?;
  ZipArchive::new(file).map_err(|_| format!("{} cannot be read as a set file.", name_of(source)))
}

/// Every file in `dir`, as paths below it joined by `/`.
fn collect(dir: &Path, prefix: &str, out: &mut Vec<String>) -> Result<(), String> {
  for entry in fs::read_dir(dir).map_err(describe)? {
    let entry = entry.map_err(describe)?;
    let name = entry.file_name().to_string_lossy().into_owned();
    if name.starts_with('.') || name.ends_with(".tmp") {
      continue;
    }
    let kind = entry.file_type().map_err(describe)?;
    if kind.is_dir() {
      collect(&entry.path(), &format!("{prefix}{name}/"), out)?;
    } else if kind.is_file() {
      out.push(format!("{prefix}{name}"));
    }
  }
  Ok(())
}

/// `wanted`, or `wanted-2`, `wanted-3` and so on, whichever is not taken in the vault.
fn free_folder(vault: &Path, wanted: &str) -> String {
  if !vault.join(wanted).exists() {
    return wanted.to_owned();
  }
  (2..).map(|n| format!("{wanted}-{n}")).find(|name| !vault.join(name).exists()).unwrap_or_default()
}

fn join(prefix: Option<&str>, name: &str) -> String {
  prefix.map_or_else(|| name.to_owned(), |top| format!("{top}/{name}"))
}

fn has_extension(path: &Path, allowed: &[&str]) -> bool {
  path.extension().and_then(|extension| extension.to_str()).is_some_and(|extension| allowed.iter().any(|one| extension.eq_ignore_ascii_case(one)))
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
  let mut name = path.as_os_str().to_owned();
  name.push(suffix);
  PathBuf::from(name)
}

fn name_of(path: &Path) -> String {
  path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_else(|| path.display().to_string())
}

fn describe(error: std::io::Error) -> String {
  error.to_string()
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::vault::write_file;
  use tempfile::tempdir;

  fn flags_vault() -> tempfile::TempDir {
    let vault = tempdir().unwrap();
    write_file(vault.path(), "flags/deck.json", r#"{"id":"flags","name":"Flags of the world"}"#).unwrap();
    write_file(vault.path(), "flags/items.json", "[]").unwrap();
    write_file(vault.path(), "flags/img/jp.svg", [0u8, 1, 2, 255]).unwrap();
    write_file(vault.path(), "flags/.notes", "mine").unwrap();
    write_file(vault.path(), "flags/items.json.tmp", "half").unwrap();
    vault
  }

  fn remove_for_tests(vault: &Path, folder: &str) -> Result<(), String> {
    fs::remove_dir_all(vault.join(folder)).map_err(describe)
  }

  /// A zip made by hand, as someone might send one.
  fn zip_of(path: &Path, files: &[(&str, &[u8])]) {
    let mut zip = ZipWriter::new(File::create(path).unwrap());
    for (name, bytes) in files {
      zip.start_file(*name, SimpleFileOptions::default()).unwrap();
      zip.write_all(bytes).unwrap();
    }
    zip.finish().unwrap();
  }

  #[test]
  fn shares_a_set_with_its_pictures_and_nothing_hidden() {
    let from = flags_vault();
    let out = tempdir().unwrap();
    let file = out.path().join("Flags of the world.typecard");
    export(from.path(), "flags", &file).unwrap();
    assert!(!out.path().join("Flags of the world.typecard.tmp").exists());

    assert_eq!(inspect(&file).unwrap(), SharedSet { id: "flags".into(), name: "Flags of the world".into(), folder: "flags".into() });

    let to = tempdir().unwrap();
    assert_eq!(import(to.path(), &file, None).unwrap(), "flags");
    let set = to.path().join("flags");
    assert_eq!(fs::read(set.join("img/jp.svg")).unwrap(), [0u8, 1, 2, 255]);
    assert_eq!(fs::read_to_string(set.join("items.json")).unwrap(), "[]");
    assert!(!set.join(".notes").exists());
    assert!(!set.join("items.json.tmp").exists());
    // Nothing is left where it was unpacked.
    assert_eq!(fs::read_dir(to.path().join(APP_DIR)).unwrap().count(), 0);
  }

  #[test]
  fn puts_a_second_copy_beside_the_first() {
    let from = flags_vault();
    let file = from.path().join("Flags.typecard");
    export(from.path(), "flags", &file).unwrap();
    assert_eq!(import(from.path(), &file, None).unwrap(), "flags-2");
    assert_eq!(import(from.path(), &file, None).unwrap(), "flags-3");
  }

  #[test]
  fn replaces_a_set_the_vault_already_has_in_its_own_folder() {
    let from = flags_vault();
    let file = from.path().join("Flags.typecard");
    export(from.path(), "flags", &file).unwrap();

    let to = tempdir().unwrap();
    write_file(to.path(), "my-flags/deck.json", r#"{"id":"flags","name":"Old flags"}"#).unwrap();
    write_file(to.path(), "my-flags/old.txt", "gone").unwrap();
    assert_eq!(import_with(to.path(), &file, Some("my-flags"), remove_for_tests).unwrap(), "my-flags");
    assert!(fs::read_to_string(to.path().join("my-flags/deck.json")).unwrap().contains("Flags of the world"));
    assert!(!to.path().join("my-flags/old.txt").exists());
    assert!(import_with(to.path(), &file, Some("not-a-set"), remove_for_tests).is_err());
  }

  #[test]
  fn opens_a_zip_made_by_hand_with_the_set_at_the_top() {
    let dir = tempdir().unwrap();
    let file = dir.path().join("tables.zip");
    zip_of(&file, &[("deck.json", br#"{"id":"times","name":"Times"}"#), ("__MACOSX/._deck.json", b"junk")]);
    assert_eq!(inspect(&file).unwrap().folder, "times");
    let to = tempdir().unwrap();
    assert_eq!(import(to.path(), &file, None).unwrap(), "times");
    assert!(!to.path().join("times/__MACOSX").exists());
  }

  #[test]
  fn never_writes_outside_the_new_set() {
    let dir = tempdir().unwrap();
    let file = dir.path().join("evil.typecard");
    zip_of(&file, &[("deck.json", br#"{"id":"evil"}"#), ("../escaped.txt", b"x"), ("/abs.txt", b"x")]);
    let to = tempdir().unwrap();
    assert_eq!(import(to.path(), &file, None).unwrap(), "evil");
    assert!(!to.path().join("escaped.txt").exists());
    assert!(!dir.path().join("escaped.txt").exists());
    // A path that climbs out is left out. One written from the root lands inside the set, where it is harmless.
    let names: Vec<_> = fs::read_dir(to.path().join("evil")).unwrap().map(|entry| entry.unwrap().file_name()).collect();
    assert!(!names.iter().any(|name| name == "escaped.txt"), "{names:?}");
    let vault_entries: Vec<_> = fs::read_dir(to.path()).unwrap().map(|entry| entry.unwrap().file_name()).collect();
    assert_eq!(vault_entries.len(), 2, "only the set and the app's folder: {vault_entries:?}");
  }

  #[test]
  fn refuses_what_is_not_a_set() {
    let dir = tempdir().unwrap();
    let empty = dir.path().join("photos.zip");
    zip_of(&empty, &[("one.jpg", b"x"), ("two/three.jpg", b"x")]);
    assert!(inspect(&empty).unwrap_err().contains("no deck.json"));
    let nameless = dir.path().join("nameless.typecard");
    zip_of(&nameless, &[("deck.json", br#"{"name":"No id"}"#)]);
    assert!(inspect(&nameless).unwrap_err().contains("no id"));
    let text = dir.path().join("notes.txt");
    fs::write(&text, "hello").unwrap();
    assert!(inspect(&text).is_err());
    let broken = dir.path().join("broken.typecard");
    fs::write(&broken, "not a zip").unwrap();
    assert!(inspect(&broken).unwrap_err().contains("cannot be read"));
  }

  #[test]
  fn saves_only_a_set_and_only_as_a_set_file() {
    let from = flags_vault();
    assert!(export(from.path(), "flags", &from.path().join("flags.zip")).is_err());
    assert!(export(from.path(), "missing", &from.path().join("missing.typecard")).is_err());
  }
}
