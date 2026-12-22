use crate::models::*;
use crate::store::TaskStore;

#[tauri::command]
pub(crate) fn get_idea_text(store: tauri::State<'_, TaskStore>) -> Result<String, String> {
    store.idea_text()
}

#[tauri::command]
pub(crate) fn save_idea_text(
    text: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<String, String> {
    store.save_idea_text(&text)
}

#[tauri::command]
pub(crate) fn list_idea_attachments(
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<TaskAttachmentInfo>, String> {
    store.list_idea_attachments()
}

#[tauri::command]
pub(crate) fn add_idea_attachment(
    name: String,
    mime_type: String,
    bytes: Vec<u8>,
    store: tauri::State<'_, TaskStore>,
) -> Result<TaskAttachmentInfo, String> {
    store.add_idea_attachment(&name, &mime_type, bytes)
}

#[tauri::command]
pub(crate) fn read_idea_attachment(
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<IdeaAttachment, String> {
    store.read_idea_attachment(&id)
}

#[tauri::command]
pub(crate) fn delete_idea_attachment(
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.delete_idea_attachment(&id)
}

#[tauri::command]
pub(crate) fn list_idea_notes(store: tauri::State<'_, TaskStore>) -> Result<Vec<IdeaNote>, String> {
    store.list_idea_notes()
}

#[tauri::command]
pub(crate) fn list_calendar_blocks(
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<CalendarBlock>, String> {
    store.list_calendar_blocks()
}

#[tauri::command]
pub(crate) fn save_calendar_block(
    id: Option<String>,
    title: String,
    day: Option<String>,
    weekday: Option<i64>,
    start_minute: i64,
    end_minute: i64,
    store: tauri::State<'_, TaskStore>,
) -> Result<CalendarBlock, String> {
    store.save_calendar_block(
        id.as_deref(),
        &title,
        day.as_deref(),
        weekday,
        start_minute,
        end_minute,
    )
}

#[tauri::command]
pub(crate) fn delete_calendar_block(
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.delete_calendar_block(&id)
}

#[tauri::command]
pub(crate) fn create_idea_note(store: tauri::State<'_, TaskStore>) -> Result<IdeaNote, String> {
    store.create_idea_note()
}

#[tauri::command]
pub(crate) fn save_idea_note(
    id: String,
    title: String,
    body: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<IdeaNote, String> {
    store.save_idea_note(&id, &title, &body)
}

#[tauri::command]
pub(crate) fn delete_idea_note(
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.delete_idea_note(&id)
}

#[tauri::command]
pub(crate) fn list_idea_note_attachments(
    note_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<TaskAttachmentInfo>, String> {
    store.list_idea_note_attachments(&note_id)
}

#[tauri::command]
pub(crate) fn add_idea_note_attachment(
    note_id: String,
    name: String,
    mime_type: String,
    bytes: Vec<u8>,
    store: tauri::State<'_, TaskStore>,
) -> Result<TaskAttachmentInfo, String> {
    store.add_idea_note_attachment(&note_id, &name, &mime_type, bytes)
}

#[tauri::command]
pub(crate) fn delete_idea_note_attachment(
    note_id: String,
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<bool, String> {
    store.delete_idea_note_attachment(&note_id, &id)
}
