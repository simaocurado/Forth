use crate::models::*;
use crate::store::TaskStore;

#[tauri::command]
pub(crate) fn list_projects(store: tauri::State<'_, TaskStore>) -> Result<Vec<Project>, String> {
    store.list_projects().map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn list_archived_projects(
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<Project>, String> {
    store
        .list_archived_projects()
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn project_details(
    project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<ProjectDetails, String> {
    store.project_details(&project_id)
}

#[tauri::command]
pub(crate) fn project_history(
    project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<ProjectHistoryEntry>, String> {
    store.project_history(&project_id)
}

#[tauri::command]
pub(crate) fn update_project_details(
    project_id: String,
    icon: Option<String>,
    color: Option<String>,
    notes: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<ProjectDetails, String> {
    store.update_project_details(&project_id, icon.as_deref(), color.as_deref(), &notes)
}

#[tauri::command]
pub(crate) fn set_project_status(
    project_id: String,
    is_completed: bool,
    is_archived: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<ProjectDetails, String> {
    store.set_project_status(&project_id, is_completed, is_archived)
}

#[tauri::command]
pub(crate) fn create_project(
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Project, String> {
    store.create_project(&title)
}

#[tauri::command]
pub(crate) fn rename_project(
    project_id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Project, String> {
    store.rename_project(&project_id, &title)
}

#[tauri::command]
pub(crate) fn delete_project(
    project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.delete_project(&project_id)
}

#[tauri::command]
pub(crate) fn set_project_backlog_enabled(
    project_id: String,
    enabled: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<Project, String> {
    store.set_project_backlog_enabled(&project_id, enabled)
}

#[tauri::command]
pub(crate) fn set_project_hidden(
    project_id: String,
    hidden: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<Project, String> {
    store.set_project_hidden(&project_id, hidden)
}

#[tauri::command]
pub(crate) fn list_project_folders(
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<ProjectFolder>, String> {
    store
        .list_project_folders()
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn create_project_folder(
    title: String,
    parent_id: Option<String>,
    color: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<ProjectFolder, String> {
    store.create_project_folder(&title, parent_id.as_deref(), color.as_deref())
}

#[tauri::command]
pub(crate) fn rename_project_folder(
    folder_id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<ProjectFolder, String> {
    store.rename_project_folder(&folder_id, &title)
}

#[tauri::command]
pub(crate) fn update_project_folder(
    folder_id: String,
    title: String,
    color: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<ProjectFolder, String> {
    store.update_project_folder(&folder_id, &title, color.as_deref())
}

#[tauri::command]
pub(crate) fn delete_project_folder(
    folder_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.delete_project_folder(&folder_id)
}

#[tauri::command]
pub(crate) fn set_project_folder(
    project_id: String,
    folder_id: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Project, String> {
    store.set_project_folder(&project_id, folder_id.as_deref())
}

#[tauri::command]
pub(crate) fn move_project(
    project_id: String,
    folder_id: Option<String>,
    before_project_id: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<Project>, String> {
    store.move_project(
        &project_id,
        folder_id.as_deref(),
        before_project_id.as_deref(),
    )
}

#[tauri::command]
pub(crate) fn move_project_folder(
    folder_id: String,
    parent_id: Option<String>,
    before_folder_id: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<ProjectFolder>, String> {
    store.move_project_folder(
        &folder_id,
        parent_id.as_deref(),
        before_folder_id.as_deref(),
    )
}
