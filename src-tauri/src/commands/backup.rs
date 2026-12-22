use crate::models::*;
use crate::store::TaskStore;

#[tauri::command]
pub(crate) fn export_backup(store: tauri::State<'_, TaskStore>) -> Result<BackupSummary, String> {
    store.export_backup()
}

#[tauri::command]
pub(crate) fn import_super_productivity_backup(
    name: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<ImportSummary, String> {
    store.import_super_productivity_backup(&name)
}

#[tauri::command]
pub(crate) fn list_backups(store: tauri::State<'_, TaskStore>) -> Result<Vec<BackupFile>, String> {
    store.list_backups()
}

#[tauri::command]
pub(crate) fn import_backup(
    name: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<ImportSummary, String> {
    store.import_backup(&name)
}
