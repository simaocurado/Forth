use crate::models::*;
use crate::store::TaskStore;

#[tauri::command]
pub(crate) fn list_saved_views(
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<SavedView>, String> {
    store.list_saved_views()
}

#[tauri::command]
pub(crate) fn save_view(
    id: Option<String>,
    title: String,
    layout: String,
    cols: i64,
    sections: Vec<SavedViewSection>,
    store: tauri::State<'_, TaskStore>,
) -> Result<SavedView, String> {
    store.save_view(id.as_deref(), &title, &layout, cols, sections)
}

#[tauri::command]
pub(crate) fn move_saved_view(
    view_id: String,
    before_view_id: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<SavedView>, String> {
    store.move_saved_view(&view_id, before_view_id.as_deref())
}

#[tauri::command]
pub(crate) fn delete_view(id: String, store: tauri::State<'_, TaskStore>) -> Result<bool, String> {
    store.delete_view(&id)
}

#[tauri::command]
pub(crate) fn create_view_task(
    view_id: String,
    section_id: String,
    title: String,
    project_id: String,
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<MovedViewTask, String> {
    store.create_view_task(&view_id, &section_id, &title, &project_id, &day)
}

#[tauri::command]
pub(crate) fn set_view_task_done(
    view_id: String,
    task_id: String,
    is_done: bool,
    completion_day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<MovedViewTask, String> {
    store.set_view_task_done_on_day(&view_id, &task_id, is_done, &completion_day)
}

#[tauri::command]
pub(crate) fn move_view_task(
    view_id: String,
    task_id: String,
    section_id: String,
    task_order: Vec<String>,
    tag_ids: Option<Vec<String>>,
    is_done: Option<bool>,
    completion_day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<MovedViewTask, String> {
    store.move_view_task_with_done_on_day(
        &view_id,
        &task_id,
        &section_id,
        task_order,
        tag_ids,
        is_done,
        &completion_day,
    )
}
