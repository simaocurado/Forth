use crate::models::*;
use crate::store::TaskStore;

#[tauri::command]
pub(crate) fn get_timer(store: tauri::State<'_, TaskStore>) -> Result<Option<Timer>, String> {
    store.active_timer()
}

#[tauri::command]
pub(crate) fn start_timer(
    id: String,
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Timer, String> {
    store.start_timer(&id, &day)
}

#[tauri::command]
pub(crate) fn stop_timer(
    day: String,
    day_start_ms: Option<i64>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Option<Task>, String> {
    store.stop_timer(&day, day_start_ms)
}

#[tauri::command]
pub(crate) fn list_worklog(
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<WorklogEntry>, String> {
    store.worklog_for_day(&day)
}

#[tauri::command]
pub(crate) fn list_time_for_day(
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<TaskTimeEntry>, String> {
    store.time_for_day(&day)
}
