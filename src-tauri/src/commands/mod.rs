pub(crate) mod backup;
pub(crate) mod habits;
pub(crate) mod ideas;
pub(crate) mod projects;
pub(crate) mod saved_views;
pub(crate) mod tags;
pub(crate) mod tasks;
pub(crate) mod time;

use crate::store::TaskStore;

#[tauri::command]
pub(crate) fn backend_status() -> &'static str {
    "Frontend React ligado ao backend Rust."
}

#[tauri::command]
pub(crate) fn get_active_project(store: tauri::State<'_, TaskStore>) -> Result<String, String> {
    store.active_project_id().map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn get_day_start(store: tauri::State<'_, TaskStore>) -> Result<String, String> {
    store.day_start().map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn set_day_start(
    time: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<String, String> {
    store.set_day_start(&time)
}

#[tauri::command]
pub(crate) fn set_active_project(
    project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<String, String> {
    store.set_active_project_id(&project_id)
}
