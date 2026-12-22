use crate::models::*;
use crate::store::TaskStore;

#[tauri::command]
pub(crate) fn list_tags(store: tauri::State<'_, TaskStore>) -> Result<Vec<Tag>, String> {
    store.list_tags().map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn create_tag(title: String, store: tauri::State<'_, TaskStore>) -> Result<Tag, String> {
    store.create_tag(&title)
}

#[tauri::command]
pub(crate) fn get_active_tag(store: tauri::State<'_, TaskStore>) -> Result<Option<String>, String> {
    store.active_tag_id()
}

#[tauri::command]
pub(crate) fn set_active_tag(
    tag_id: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Option<String>, String> {
    store.set_active_tag_id(tag_id.as_deref())
}

#[tauri::command]
pub(crate) fn rename_tag(
    id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Tag, String> {
    store.rename_tag(&id, &title)
}

#[tauri::command]
pub(crate) fn delete_tag(id: String, store: tauri::State<'_, TaskStore>) -> Result<(), String> {
    store.delete_tag(&id)
}

#[tauri::command]
pub(crate) fn set_task_tags(
    id: String,
    tag_ids: Vec<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_task_tags(&id, &tag_ids)
}

#[tauri::command]
pub(crate) fn list_tag_tasks(
    tag_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<Task>, String> {
    store.list_for_tag(&tag_id)
}
