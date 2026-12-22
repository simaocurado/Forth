use crate::models::*;
use crate::repeat::RepeatRule;
use crate::store::TaskStore;

#[tauri::command]
pub(crate) fn list_tasks(
    project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<Task>, String> {
    store
        .list_for_project(&project_id)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn list_today_tasks(
    day: String,
    start_ms: i64,
    end_ms: i64,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<Task>, String> {
    store.list_for_today(&day, start_ms, end_ms)
}

#[tauri::command]
pub(crate) fn search_tasks(
    query: String,
    include_completed: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<TaskSearchResponse, String> {
    store.search_tasks(&query, include_completed)
}

#[tauri::command]
pub(crate) fn set_time_estimate(
    id: String,
    time_estimate: Option<i64>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_time_estimate(&id, time_estimate)
}

#[tauri::command]
pub(crate) fn set_task_notes(
    id: String,
    notes: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_task_notes(&id, &notes)
}

#[tauri::command]
pub(crate) fn get_task_deadline(
    task_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Option<String>, String> {
    store.task_deadline(&task_id)
}

#[tauri::command]
pub(crate) fn set_task_deadline(
    task_id: String,
    day: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Option<String>, String> {
    store.set_task_deadline(&task_id, day.as_deref())
}

#[tauri::command]
pub(crate) fn archive_completed_tasks(
    ids: Vec<String>,
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<usize, String> {
    store.archive_completed_tasks(&ids, &day)
}

#[tauri::command]
pub(crate) fn list_task_attachments(
    task_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<TaskAttachmentInfo>, String> {
    store.list_task_attachments(&task_id)
}

#[tauri::command]
pub(crate) fn add_task_attachment(
    task_id: String,
    name: String,
    mime_type: String,
    bytes: Vec<u8>,
    store: tauri::State<'_, TaskStore>,
) -> Result<TaskAttachmentInfo, String> {
    store.add_task_attachment(&task_id, &name, &mime_type, bytes)
}

#[tauri::command]
pub(crate) fn read_task_attachment(
    task_id: String,
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<TaskAttachment, String> {
    store.read_task_attachment(&task_id, &id)
}

#[tauri::command]
pub(crate) fn delete_task_attachment(
    task_id: String,
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.delete_task_attachment(&task_id, &id)
}

#[tauri::command]
pub(crate) fn create_task(
    title: String,
    project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.create_in_project(&title, &project_id)
}

#[tauri::command]
pub(crate) fn create_task_for_today(
    title: String,
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.create_for_today(&title, &day)
}

#[tauri::command]
pub(crate) fn create_subtask(
    parent_id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.create_subtask(&parent_id, &title)
}

#[tauri::command]
pub(crate) fn create_subtask_for_today(
    parent_id: String,
    title: String,
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.create_subtask_for_today(&parent_id, &title, &day)
}

#[tauri::command]
pub(crate) fn duplicate_task(
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.duplicate_task(&id)
}

#[tauri::command]
pub(crate) fn update_task_title(
    id: String,
    title: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.update_title(&id, &title)
}

#[tauri::command]
pub(crate) fn set_task_due_day(
    id: String,
    due_day: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_due_day(&id, due_day.as_deref())
}

#[tauri::command]
pub(crate) fn set_task_due_with_time(
    id: String,
    due_with_time: Option<i64>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_due_with_time(&id, due_with_time)
}

#[tauri::command]
pub(crate) fn schedule_task_for_today(
    id: String,
    day: String,
    start_ms: i64,
    end_ms: i64,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.schedule_for_today(&id, &day, start_ms, end_ms)
}

#[tauri::command]
pub(crate) fn set_task_done(
    id: String,
    is_done: bool,
    completion_day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_done_on_day(&id, is_done, &completion_day)
}

#[tauri::command]
pub(crate) fn get_repeat_rule(
    task_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Option<RepeatRule>, String> {
    store.get_repeat_rule(&task_id)
}

#[tauri::command]
pub(crate) fn save_repeat_rule(
    task_id: String,
    anchor_day: String,
    cycle: String,
    every: u32,
    weekdays: Vec<u32>,
    until_day: Option<String>,
    paused: bool,
    completion_day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<RepeatRule, String> {
    store.save_repeat_rule_on_day(
        &task_id,
        &anchor_day,
        &cycle,
        every,
        weekdays,
        until_day.as_deref(),
        paused,
        &completion_day,
    )
}

#[tauri::command]
pub(crate) fn delete_repeat_rule(
    task_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.delete_repeat_rule(&task_id)
}

#[tauri::command]
pub(crate) fn move_task(
    id: String,
    direction: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.move_task(&id, &direction)
}

#[tauri::command]
pub(crate) fn move_today_task(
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
pub(crate) fn move_task_to_project(
    id: String,
    target_project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.move_task_to_project(&id, &target_project_id)
}

#[tauri::command]
pub(crate) fn set_task_backlog(
    id: String,
    is_backlog: bool,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.set_task_backlog(&id, is_backlog)
}

#[tauri::command]
pub(crate) fn nest_task(
    id: String,
    parent_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.nest_task(&id, &parent_id)
}

#[tauri::command]
pub(crate) fn promote_subtask(
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.promote_subtask(&id)
}

#[tauri::command]
pub(crate) fn delete_task(id: String, store: tauri::State<'_, TaskStore>) -> Result<Task, String> {
    store.delete(&id)
}

#[tauri::command]
pub(crate) fn restore_task(id: String, store: tauri::State<'_, TaskStore>) -> Result<Task, String> {
    store.restore(&id)
}
