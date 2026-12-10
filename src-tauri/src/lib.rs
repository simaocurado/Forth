mod tasks;

use tasks::{
    BackupFile, BackupSummary, ImportSummary, Project, ProjectFolder, Tag, Task,
    TaskSearchResponse, TaskStore, TaskTimeEntry, Timer, WorklogEntry,
};
use tauri::Manager;

#[tauri::command]
fn backend_status() -> &'static str {
    "Frontend React ligado ao backend Rust."
}

#[tauri::command]
fn list_tasks(project_id: String, store: tauri::State<'_, TaskStore>) -> Result<Vec<Task>, String> {
    store
        .list_for_project(&project_id)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn list_today_tasks(
    day: String,
    start_ms: i64,
    end_ms: i64,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<Task>, String> {
    store.list_for_today(&day, start_ms, end_ms)
}

#[tauri::command]
fn list_tag_tasks(tag_id: String, store: tauri::State<'_, TaskStore>) -> Result<Vec<Task>, String> {
    store.list_for_tag(&tag_id)
}

#[tauri::command]
fn search_tasks(
    query: String,
    include_completed: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<TaskSearchResponse, String> {
    store.search_tasks(&query, include_completed)
}

#[tauri::command]
fn set_time_estimate(
    id: String,
    time_estimate: Option<i64>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_time_estimate(&id, time_estimate)
}

#[tauri::command]
fn set_task_notes(
    id: String,
    notes: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_task_notes(&id, &notes)
}

#[tauri::command]
fn list_tags(store: tauri::State<'_, TaskStore>) -> Result<Vec<Tag>, String> {
    store.list_tags().map_err(|error| error.to_string())
}

#[tauri::command]
fn create_tag(title: String, store: tauri::State<'_, TaskStore>) -> Result<Tag, String> {
    store.create_tag(&title)
}

#[tauri::command]
fn get_active_tag(store: tauri::State<'_, TaskStore>) -> Result<Option<String>, String> {
    store.active_tag_id()
}

#[tauri::command]
fn set_active_tag(
    tag_id: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Option<String>, String> {
    store.set_active_tag_id(tag_id.as_deref())
}

#[tauri::command]
fn rename_tag(
    id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Tag, String> {
    store.rename_tag(&id, &title)
}

#[tauri::command]
fn delete_tag(id: String, store: tauri::State<'_, TaskStore>) -> Result<(), String> {
    store.delete_tag(&id)
}

#[tauri::command]
fn set_task_tags(
    id: String,
    tag_ids: Vec<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_task_tags(&id, &tag_ids)
}

#[tauri::command]
fn get_timer(store: tauri::State<'_, TaskStore>) -> Result<Option<Timer>, String> {
    store.active_timer()
}

#[tauri::command]
fn start_timer(
    id: String,
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Timer, String> {
    store.start_timer(&id, &day)
}

#[tauri::command]
fn stop_timer(
    day: String,
    day_start_ms: Option<i64>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Option<Task>, String> {
    store.stop_timer(&day, day_start_ms)
}

#[tauri::command]
fn export_backup(store: tauri::State<'_, TaskStore>) -> Result<BackupSummary, String> {
    store.export_backup()
}

#[tauri::command]
fn import_super_productivity_backup(
    name: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<ImportSummary, String> {
    store.import_super_productivity_backup(&name)
}

#[tauri::command]
fn list_backups(store: tauri::State<'_, TaskStore>) -> Result<Vec<BackupFile>, String> {
    store.list_backups()
}

#[tauri::command]
fn import_backup(
    name: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<ImportSummary, String> {
    store.import_backup(&name)
}

#[tauri::command]
fn list_worklog(
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<WorklogEntry>, String> {
    store.worklog_for_day(&day)
}

#[tauri::command]
fn list_time_for_day(
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<TaskTimeEntry>, String> {
    store.time_for_day(&day)
}

#[tauri::command]
fn create_task(
    title: String,
    project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.create_in_project(&title, &project_id)
}

#[tauri::command]
fn create_task_for_today(
    title: String,
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.create_for_today(&title, &day)
}

#[tauri::command]
fn create_subtask(
    parent_id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.create_subtask(&parent_id, &title)
}

#[tauri::command]
fn create_subtask_for_today(
    parent_id: String,
    title: String,
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.create_subtask_for_today(&parent_id, &title, &day)
}

#[tauri::command]
fn duplicate_task(id: String, store: tauri::State<'_, TaskStore>) -> Result<Task, String> {
    store.duplicate_task(&id)
}

#[tauri::command]
fn list_projects(store: tauri::State<'_, TaskStore>) -> Result<Vec<Project>, String> {
    store.list_projects().map_err(|error| error.to_string())
}

#[tauri::command]
fn create_project(title: String, store: tauri::State<'_, TaskStore>) -> Result<Project, String> {
    store.create_project(&title)
}

#[tauri::command]
fn rename_project(
    project_id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Project, String> {
    store.rename_project(&project_id, &title)
}

#[tauri::command]
fn set_project_backlog_enabled(
    project_id: String,
    enabled: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<Project, String> {
    store.set_project_backlog_enabled(&project_id, enabled)
}

#[tauri::command]
fn set_project_hidden(
    project_id: String,
    hidden: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<Project, String> {
    store.set_project_hidden(&project_id, hidden)
}

#[tauri::command]
fn list_project_folders(store: tauri::State<'_, TaskStore>) -> Result<Vec<ProjectFolder>, String> {
    store
        .list_project_folders()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn create_project_folder(
    title: String,
    parent_id: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<ProjectFolder, String> {
    store.create_project_folder(&title, parent_id.as_deref())
}

#[tauri::command]
fn rename_project_folder(
    folder_id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<ProjectFolder, String> {
    store.rename_project_folder(&folder_id, &title)
}

#[tauri::command]
fn delete_project_folder(
    folder_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.delete_project_folder(&folder_id)
}

#[tauri::command]
fn set_project_folder(
    project_id: String,
    folder_id: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Project, String> {
    store.set_project_folder(&project_id, folder_id.as_deref())
}

#[tauri::command]
fn move_project(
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
fn get_active_project(store: tauri::State<'_, TaskStore>) -> Result<String, String> {
    store.active_project_id().map_err(|error| error.to_string())
}

#[tauri::command]
fn get_day_start(store: tauri::State<'_, TaskStore>) -> Result<String, String> {
    store.day_start().map_err(|error| error.to_string())
}

#[tauri::command]
fn set_day_start(time: String, store: tauri::State<'_, TaskStore>) -> Result<String, String> {
    store.set_day_start(&time)
}

#[tauri::command]
fn set_active_project(
    project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<String, String> {
    store.set_active_project_id(&project_id)
}

#[tauri::command]
fn update_task_title(
    id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.update_title(&id, &title)
}

#[tauri::command]
fn set_task_due_day(
    id: String,
    due_day: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_due_day(&id, due_day.as_deref())
}

#[tauri::command]
fn set_task_due_with_time(
    id: String,
    due_with_time: Option<i64>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_due_with_time(&id, due_with_time)
}

#[tauri::command]
fn schedule_task_for_today(
    id: String,
    day: String,
    start_ms: i64,
    end_ms: i64,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.schedule_for_today(&id, &day, start_ms, end_ms)
}

#[tauri::command]
fn set_task_done(
    id: String,
    is_done: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_done(&id, is_done)
}

#[tauri::command]
fn move_task(
    id: String,
    direction: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.move_task(&id, &direction)
}

#[tauri::command]
fn move_today_task(
    id: String,
    direction: String,
    day: String,
    start_ms: i64,
    end_ms: i64,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.move_today_task(&id, &direction, &day, start_ms, end_ms)
}

#[tauri::command]
fn move_task_to_project(
    id: String,
    target_project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.move_task_to_project(&id, &target_project_id)
}

#[tauri::command]
fn set_task_backlog(
    id: String,
    is_backlog: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_task_backlog(&id, is_backlog)
}

#[tauri::command]
fn nest_task(
    id: String,
    parent_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.nest_task(&id, &parent_id)
}

#[tauri::command]
fn promote_subtask(id: String, store: tauri::State<'_, TaskStore>) -> Result<Task, String> {
    store.promote_subtask(&id)
}

#[tauri::command]
fn delete_task(id: String, store: tauri::State<'_, TaskStore>) -> Result<Task, String> {
    store.delete(&id)
}

#[tauri::command]
fn restore_task(id: String, store: tauri::State<'_, TaskStore>) -> Result<Task, String> {
    store.restore(&id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let path = app.path().app_data_dir()?.join("tasks.sqlite3");
            app.manage(TaskStore::new(path)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            backend_status,
            list_tasks,
            list_today_tasks,
            list_tag_tasks,
            search_tasks,
            set_task_notes,
            set_time_estimate,
            list_tags,
            create_tag,
            delete_tag,
            rename_tag,
            get_active_tag,
            set_active_tag,
            set_task_tags,
            get_timer,
            start_timer,
            stop_timer,
            list_time_for_day,
            list_worklog,
            export_backup,
            list_backups,
            import_backup,
            import_super_productivity_backup,
            create_task,
            create_task_for_today,
            create_subtask,
            create_subtask_for_today,
            duplicate_task,
            list_projects,
            create_project,
            rename_project,
            set_project_backlog_enabled,
            set_project_hidden,
            list_project_folders,
            create_project_folder,
            rename_project_folder,
            delete_project_folder,
            set_project_folder,
            move_project,
            get_active_project,
            get_day_start,
            set_day_start,
            set_active_project,
            update_task_title,
            set_task_due_day,
            set_task_due_with_time,
            schedule_task_for_today,
            set_task_done,
            move_task,
            move_today_task,
            move_task_to_project,
            set_task_backlog,
            promote_subtask,
            nest_task,
            delete_task,
            restore_task
        ])
        .run(tauri::generate_context!())
        .expect("falha ao iniciar Forth");
}
