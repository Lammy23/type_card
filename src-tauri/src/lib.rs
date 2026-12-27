mod share;
mod update;
mod vault;
mod watch;

use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

/// The vault that is open, while it is being watched for changes made outside the app.
#[derive(Default)]
struct Watching(Mutex<Option<watch::VaultWatch>>);

/// The folder offered as the place for a new vault.
#[tauri::command]
fn default_vault_parent(app: AppHandle) -> Option<String> {
  app.path().document_dir().ok().map(|path| path.to_string_lossy().into_owned())
}

/// Make a new, empty vault and return its path.
#[tauri::command]
fn vault_create(parent: String, name: String) -> Result<String, String> {
  vault::create(Path::new(&parent), &name).map(|path| path.to_string_lossy().into_owned())
}

/// Read a vault's sets, let the window load images from its folder, and
/// start telling the window when its sets change on disk.
#[tauri::command]
fn vault_open(app: AppHandle, watching: State<Watching>, path: String) -> Result<vault::VaultContents, String> {
  let contents = vault::open(Path::new(&path))?;
  app
    .asset_protocol_scope()
    .allow_directory(&path, true)
    .map_err(|error| error.to_string())?;

  let mut current = watching.0.lock().map_err(|error| error.to_string())?;
  if current.as_ref().is_none_or(|watch| watch.path != Path::new(&path)) {
    let window = app.clone();
    // A vault that cannot be watched still opens. It is only read again when asked.
    *current = watch::watch(Path::new(&path), move || {
      let _ = window.emit("vault-changed", ());
    })
    .ok();
  }
  Ok(contents)
}

/// Read one of the text files the app keeps in a vault for agents.
#[tauri::command]
fn vault_read_text(vault: String, relative: String) -> Result<Option<String>, String> {
  vault::read_text(Path::new(&vault), &relative)
}

/// Write one file of an example set into a vault. The contents are the
/// file's bytes, so pictures and 3D scenes are copied as faithfully as text.
#[tauri::command]
fn vault_write_file(vault: String, relative: String, contents: Vec<u8>) -> Result<(), String> {
  vault::write_file(Path::new(&vault), &relative, contents)
}

/// Copy a file the person picked, such as a picture, into a set's folder.
#[tauri::command]
fn vault_import_file(vault: String, source: String, relative: String) -> Result<(), String> {
  vault::import_file(Path::new(&vault), Path::new(&source), &relative)
}

/// Move one set's folder to the Recycle Bin.
#[tauri::command]
fn vault_remove_deck(vault: String, folder: String) -> Result<(), String> {
  vault::remove_deck(Path::new(&vault), &folder)
}

/// Save sets as a single file, to send to someone else: one set, or a
/// sidebar folder of them under its name.
#[tauri::command]
fn set_export(vault: String, folders: Vec<String>, group: Option<String>, target: String) -> Result<(), String> {
  share::export(Path::new(&vault), &folders, group.as_deref(), Path::new(&target))
}

/// Which sets a shared file holds, before anything is written.
#[tauri::command]
fn set_inspect(source: String) -> Result<share::SharedFile, String> {
  share::inspect(Path::new(&source))
}

/// Unpack a shared file's sets into the vault. `replace` maps the id of a
/// set the vault has to its folder, which the new copy takes.
#[tauri::command]
fn set_import(vault: String, source: String, replace: HashMap<String, String>) -> Result<Vec<share::ImportedSet>, String> {
  share::import(Path::new(&vault), Path::new(&source), &replace)
}

/// The Node the installer carries, which a chat app is told to start the
/// vault's MCP server with. None where the app was built without it.
#[tauri::command]
fn bundled_node(app: AppHandle) -> Option<String> {
  let path = app.path().resource_dir().ok()?.join("node").join("node.exe");
  if !path.is_file() {
    return None;
  }
  // Windows gives the app's folder as `\\?\C:\...`, which a chat app is
  // better given as the plain `C:\...` that a person would recognise.
  let path = path.to_string_lossy().into_owned();
  Some(match path.strip_prefix(r"\\?\") {
    Some(plain) if !plain.starts_with(r"UNC\") => plain.to_owned(),
    _ => path,
  })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_sql::Builder::default().build())
    .manage(Watching::default())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      default_vault_parent,
      bundled_node,
      vault_create,
      vault_open,
      vault_read_text,
      vault_write_file,
      vault_import_file,
      vault_remove_deck,
      set_export,
      set_inspect,
      set_import,
      update::update_latest
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
