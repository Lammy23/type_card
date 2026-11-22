//! Sharing sets as one file. The file is a zip of the sets' folders, named
//! `<name>.typecard`, so it can be sent to someone and opened in their vault,
//! or unzipped by hand. It holds one set, or every set in a folder of the
//! sidebar with that folder's name beside them in `typecard.json`. Progress
//! is never in it: that stays in the vault it was made in.
//!
//! A file made before folders could be shared holds one set, and reads as a
//! file of one set with no folder.

use serde::Serialize;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::vault::{APP_DIR, deck_folder, is_folder_name, resolve_inside};

/// The extension of a shared set file.
pub const EXTENSION: &str = "typecard";

/// What a file says about the sets in it, beside them at the top.
const MANIFEST: &str = "typecard.json";

/// The most a shared file may hold once unpacked, so a broken file cannot fill the disk.
const MOST_BYTES: u64 = 1 << 30;

/// One set in a shared file, read before anything is written.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SharedSet {
  /// The set's id, from its deck.json. A vault holds one set for each id.
  pub id: String,
  /// The set's name, as the app shows it.
  pub name: String,
  /// The folder on disk it is unpacked into, unless one of that name is taken.
  pub folder: String,
}

/// What a shared file holds.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SharedFile {
  /// The name of the sidebar folder the sets were shared from. None for a single set.
  pub group: Option<String>,
  pub sets: Vec<SharedSet>,
}

/// A set that was unpacked into the vault: its id, and the folder on disk it is in.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImportedSet {
  pub id: String,
  pub folder: String,
}

/// Write sets' folders into one file at `target`. `group` is the name of the
/// sidebar folder they are shared as, if they are. Hidden files, and files
/// half written by the app, are left out. The file is written whole under
/// another name and then moved into place.
pub fn export(vault: &Path, folders: &[String], group: Option<&str>, target: &Path) -> Result<(), String> {
  if folders.is_empty() {
    return Err("There is no set to export.".into());
  }
  if !has_extension(target, &[EXTENSION]) {
    return Err(format!("Sets are saved as a .{EXTENSION} file."));
  }
  let mut sets = Vec::new();
  for folder in folders {
    let source = deck_folder(vault, folder)?;
    let mut files = Vec::new();
    collect(&source, "", &mut files)?;
    files.sort();
    sets.push((folder, source, files));
  }

  let partial = with_suffix(target, ".tmp");
  let written = (|| -> Result<(), String> {
    let mut zip = ZipWriter::new(File::create(&partial).map_err(describe)?);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    if let Some(group) = group {
      zip.start_file(MANIFEST, options).map_err(|error| error.to_string())?;
      zip.write_all(serde_json::json!({ "group": group }).to_string().as_bytes()).map_err(describe)?;
    }
    for (folder, source, files) in &sets {
      for relative in files {
        zip.start_file(format!("{folder}/{relative}"), options).map_err(|error| error.to_string())?;
        zip.write_all(&fs::read(source.join(relative)).map_err(describe)?).map_err(describe)?;
      }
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

/// Read which sets a file holds, without writing anything.
pub fn inspect(source: &Path) -> Result<SharedFile, String> {
  let mut archive = open_archive(source)?;
  let prefixes = layout(&mut archive, source)?;
  let mut sets = Vec::new();
  for prefix in &prefixes {
    let deck_json = read_entry(&mut archive, &join(prefix.as_deref(), "deck.json"))?;
    let deck: serde_json::Value = serde_json::from_slice(&deck_json).map_err(|error| format!("{}deck.json cannot be read: {error}.", described(prefix)))?;
    let field = |key: &str| deck.get(key).and_then(|value| value.as_str()).map(str::trim).filter(|value| !value.is_empty()).map(str::to_owned);
    let id = field("id").ok_or_else(|| format!("{}deck.json has no id.", described(prefix)))?;
    if sets.iter().any(|set: &SharedSet| set.id == id) {
      return Err(format!("The file holds two sets with the id \"{id}\"."));
    }
    let name = field("name").unwrap_or_else(|| id.clone());
    let folder = prefix.clone().filter(|top| is_folder_name(top)).or_else(|| Some(id.clone()).filter(|id| is_folder_name(id))).unwrap_or_else(|| "set".to_owned());
    sets.push(SharedSet { id, name, folder });
  }
  let group = read_entry(&mut archive, MANIFEST)
    .ok()
    .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
    .and_then(|manifest| manifest.get("group").and_then(|group| group.as_str()).map(str::trim).filter(|group| !group.is_empty()).map(str::to_owned));
  Ok(SharedFile { group, sets })
}

/// Unpack every set in a shared file into the vault, and say where each went.
/// `replace` maps the id of a set the vault already has to its folder on
/// disk: that folder goes to the Recycle Bin and the new copy takes its
/// place. Any other set gets a folder of its own, beside any of the same name.
pub fn import(vault: &Path, source: &Path, replace: &HashMap<String, String>) -> Result<Vec<ImportedSet>, String> {
  import_with(vault, source, replace, crate::vault::remove_deck)
}

/// `import`, with how a replaced set is taken away given, so tests can keep the Recycle Bin out of it.
fn import_with(vault: &Path, source: &Path, replace: &HashMap<String, String>, remove: impl Fn(&Path, &str) -> Result<(), String>) -> Result<Vec<ImportedSet>, String> {
  let shared = inspect(source)?;
  for folder in replace.values() {
    deck_folder(vault, folder)?;
  }
  let mut archive = open_archive(source)?;
  let prefixes = layout(&mut archive, source)?;

  // Each set is unpacked in the app's own folder first and moved into place
  // whole, so the vault never shows half a set.
  let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|since| since.as_nanos()).unwrap_or_default();
  let staging = vault.join(APP_DIR).join(format!("import-{stamp}"));
  let result = (|| -> Result<Vec<ImportedSet>, String> {
    let mut total = 0u64;
    for index in 0..archive.len() {
      let mut file = archive.by_index(index).map_err(|error| error.to_string())?;
      if file.is_dir() {
        continue;
      }
      let Some(path) = file.enclosed_name().and_then(|path| clean(&path)) else { continue };
      // The file's own note about its sets is not part of any set.
      if path == MANIFEST {
        continue;
      }
      let Some((at, relative)) = prefixes.iter().enumerate().find_map(|(at, prefix)| match prefix {
        Some(top) => path.strip_prefix(&format!("{top}/")).map(|inner| (at, inner.to_owned())),
        None => Some((at, path.clone())),
      }) else {
        continue;
      };
      let mut bytes = Vec::new();
      (&mut file).take(MOST_BYTES + 1).read_to_end(&mut bytes).map_err(describe)?;
      total += bytes.len() as u64;
      if total > MOST_BYTES {
        return Err("The file is larger than it can be: over 1 GB once unpacked.".into());
      }
      let written = resolve_inside(&staging.join(at.to_string()), &relative)?;
      if let Some(parent) = written.parent() {
        fs::create_dir_all(parent).map_err(describe)?;
      }
      fs::write(written, bytes).map_err(describe)?;
    }

    let mut imported = Vec::new();
    for (at, set) in shared.sets.iter().enumerate() {
      let unpacked = staging.join(at.to_string());
      if !unpacked.join("deck.json").is_file() {
        return Err(format!("{} has no deck.json in the file.", set.name));
      }
      let target = match replace.get(&set.id) {
        Some(folder) => {
          remove(vault, folder)?;
          folder.clone()
        }
        None => free_folder(vault, &set.folder),
      };
      fs::rename(&unpacked, vault.join(&target)).map_err(describe)?;
      imported.push(ImportedSet { id: set.id.clone(), folder: target });
    }
    Ok(imported)
  })();
  let _ = fs::remove_dir_all(&staging);
  result
}

/// Where the sets are inside the zip: one set with its deck.json at the top
/// (None), or one folder for each set.
fn layout(archive: &mut ZipArchive<File>, source: &Path) -> Result<Vec<Option<String>>, String> {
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
    return Ok(vec![None]);
  }
  let mut tops: Vec<String> = paths
    .iter()
    .filter_map(|path| path.strip_suffix("/deck.json"))
    .filter(|top| !top.contains('/'))
    .map(str::to_owned)
    .collect();
  tops.sort();
  tops.dedup();
  if tops.is_empty() {
    return Err(format!("{} holds no Type Card set: there is no deck.json in it.", name_of(source)));
  }
  Ok(tops.into_iter().map(Some).collect())
}

/// The start of a message about one set in the file.
fn described(prefix: &Option<String>) -> String {
  prefix.as_ref().map_or_else(|| "The set's ".to_owned(), |top| format!("{top}/"))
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
    return Err(format!("{} is not a set file: sets are shared as a .{EXTENSION} or .zip file.", name_of(source)));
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

  fn chemistry_vault() -> tempfile::TempDir {
    let vault = tempdir().unwrap();
    write_file(vault.path(), "elements/deck.json", r#"{"id":"elements","name":"Element symbols"}"#).unwrap();
    write_file(vault.path(), "elements/items.json", "[]").unwrap();
    write_file(vault.path(), "elements/img/h.svg", [0u8, 1, 2, 255]).unwrap();
    write_file(vault.path(), "elements/.notes", "mine").unwrap();
    write_file(vault.path(), "elements/items.json.tmp", "half").unwrap();
    write_file(vault.path(), "gases/deck.json", r#"{"id":"gases","name":"Noble gases"}"#).unwrap();
    vault
  }

  fn none() -> HashMap<String, String> {
    HashMap::new()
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

  fn set(id: &str, name: &str, folder: &str) -> SharedSet {
    SharedSet { id: id.into(), name: name.into(), folder: folder.into() }
  }

  #[test]
  fn shares_a_set_with_its_pictures_and_nothing_hidden() {
    let from = chemistry_vault();
    let out = tempdir().unwrap();
    let file = out.path().join("Element symbols.typecard");
    export(from.path(), &["elements".into()], None, &file).unwrap();
    assert!(!out.path().join("Element symbols.typecard.tmp").exists());

    assert_eq!(inspect(&file).unwrap(), SharedFile { group: None, sets: vec![set("elements", "Element symbols", "elements")] });

    let to = tempdir().unwrap();
    assert_eq!(import(to.path(), &file, &none()).unwrap(), [ImportedSet { id: "elements".into(), folder: "elements".into() }]);
    let unpacked = to.path().join("elements");
    assert_eq!(fs::read(unpacked.join("img/h.svg")).unwrap(), [0u8, 1, 2, 255]);
    assert_eq!(fs::read_to_string(unpacked.join("items.json")).unwrap(), "[]");
    assert!(!unpacked.join(".notes").exists());
    assert!(!unpacked.join("items.json.tmp").exists());
    // Nothing is left where it was unpacked.
    assert_eq!(fs::read_dir(to.path().join(APP_DIR)).unwrap().count(), 0);
  }

  #[test]
  fn shares_a_folder_of_sets_with_its_name() {
    let from = chemistry_vault();
    let file = from.path().join("Chemistry.typecard");
    export(from.path(), &["elements".into(), "gases".into()], Some("Chemistry"), &file).unwrap();
    assert_eq!(
      inspect(&file).unwrap(),
      SharedFile { group: Some("Chemistry".into()), sets: vec![set("elements", "Element symbols", "elements"), set("gases", "Noble gases", "gases")] }
    );
    let to = tempdir().unwrap();
    let imported = import(to.path(), &file, &none()).unwrap();
    assert_eq!(imported.iter().map(|set| set.folder.as_str()).collect::<Vec<_>>(), ["elements", "gases"]);
    assert!(to.path().join("gases/deck.json").is_file());
    // The note about the folder is the file's, not a set's.
    assert!(!to.path().join(MANIFEST).exists());
    assert!(!to.path().join("elements").join(MANIFEST).exists());
  }

  #[test]
  fn still_opens_a_file_made_before_folders_could_be_shared() {
    // What the app wrote for a single set: its folder, and nothing beside it.
    let dir = tempdir().unwrap();
    let file = dir.path().join("Flags.typecard");
    zip_of(&file, &[("flags/deck.json", br#"{"id":"flags","name":"Flags"}"#), ("flags/items.json", b"[]"), ("flags/img/jp.svg", b"<svg/>")]);
    assert_eq!(inspect(&file).unwrap(), SharedFile { group: None, sets: vec![set("flags", "Flags", "flags")] });
    let to = tempdir().unwrap();
    import(to.path(), &file, &none()).unwrap();
    assert!(to.path().join("flags/img/jp.svg").is_file());
  }

  #[test]
  fn puts_a_second_copy_beside_the_first() {
    let from = chemistry_vault();
    let file = from.path().join("Elements.typecard");
    export(from.path(), &["elements".into()], None, &file).unwrap();
    assert_eq!(import(from.path(), &file, &none()).unwrap()[0].folder, "elements-2");
    assert_eq!(import(from.path(), &file, &none()).unwrap()[0].folder, "elements-3");
  }

  #[test]
  fn replaces_the_sets_the_vault_already_has_in_their_own_folders() {
    let from = chemistry_vault();
    let file = from.path().join("Chemistry.typecard");
    export(from.path(), &["elements".into(), "gases".into()], Some("Chemistry"), &file).unwrap();

    let to = tempdir().unwrap();
    write_file(to.path(), "my-elements/deck.json", r#"{"id":"elements","name":"Old elements"}"#).unwrap();
    write_file(to.path(), "my-elements/old.txt", "gone").unwrap();
    let replace = HashMap::from([("elements".to_owned(), "my-elements".to_owned())]);
    let imported = import_with(to.path(), &file, &replace, remove_for_tests).unwrap();
    assert_eq!(imported, [ImportedSet { id: "elements".into(), folder: "my-elements".into() }, ImportedSet { id: "gases".into(), folder: "gases".into() }]);
    assert!(fs::read_to_string(to.path().join("my-elements/deck.json")).unwrap().contains("Element symbols"));
    assert!(!to.path().join("my-elements/old.txt").exists());
    let wrong = HashMap::from([("elements".to_owned(), "not-a-set".to_owned())]);
    assert!(import_with(to.path(), &file, &wrong, remove_for_tests).is_err());
  }

  #[test]
  fn opens_a_zip_made_by_hand_with_the_set_at_the_top() {
    let dir = tempdir().unwrap();
    let file = dir.path().join("tables.zip");
    zip_of(&file, &[("deck.json", br#"{"id":"times","name":"Times"}"#), ("__MACOSX/._deck.json", b"junk")]);
    assert_eq!(inspect(&file).unwrap().sets[0].folder, "times");
    let to = tempdir().unwrap();
    assert_eq!(import(to.path(), &file, &none()).unwrap()[0].folder, "times");
    assert!(!to.path().join("times/__MACOSX").exists());
  }

  #[test]
  fn never_writes_outside_the_new_set() {
    let dir = tempdir().unwrap();
    let file = dir.path().join("evil.typecard");
    zip_of(&file, &[("deck.json", br#"{"id":"evil"}"#), ("../escaped.txt", b"x"), ("/abs.txt", b"x")]);
    let to = tempdir().unwrap();
    assert_eq!(import(to.path(), &file, &none()).unwrap()[0].folder, "evil");
    assert!(!to.path().join("escaped.txt").exists());
    assert!(!dir.path().join("escaped.txt").exists());
    // A path that climbs out is left out. One written from the root lands inside the set, where it is harmless.
    let vault_entries: Vec<_> = fs::read_dir(to.path()).unwrap().map(|entry| entry.unwrap().file_name()).collect();
    assert_eq!(vault_entries.len(), 2, "only the set and the app's folder: {vault_entries:?}");
  }

  #[test]
  fn refuses_what_is_not_a_set() {
    let dir = tempdir().unwrap();
    let photos = dir.path().join("photos.zip");
    zip_of(&photos, &[("one.jpg", b"x"), ("two/three.jpg", b"x")]);
    assert!(inspect(&photos).unwrap_err().contains("no deck.json"));
    let nameless = dir.path().join("nameless.typecard");
    zip_of(&nameless, &[("deck.json", br#"{"name":"No id"}"#)]);
    assert!(inspect(&nameless).unwrap_err().contains("no id"));
    let twins = dir.path().join("twins.typecard");
    zip_of(&twins, &[("a/deck.json", br#"{"id":"same"}"#), ("b/deck.json", br#"{"id":"same"}"#)]);
    assert!(inspect(&twins).unwrap_err().contains("two sets"));
    let text = dir.path().join("notes.txt");
    fs::write(&text, "hello").unwrap();
    assert!(inspect(&text).is_err());
    let broken = dir.path().join("broken.typecard");
    fs::write(&broken, "not a zip").unwrap();
    assert!(inspect(&broken).unwrap_err().contains("cannot be read"));
  }

  #[test]
  fn saves_only_sets_and_only_as_a_set_file() {
    let from = chemistry_vault();
    assert!(export(from.path(), &["elements".into()], None, &from.path().join("elements.zip")).is_err());
    assert!(export(from.path(), &["missing".into()], None, &from.path().join("missing.typecard")).is_err());
    assert!(export(from.path(), &[], Some("Empty"), &from.path().join("empty.typecard")).is_err());
  }
}
