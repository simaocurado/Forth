use crate::models::*;
use crate::store::TaskStore;

#[tauri::command]
pub(crate) fn list_habits(store: tauri::State<'_, TaskStore>) -> Result<Vec<Habit>, String> {
    store.list_habits()
}

#[tauri::command]
pub(crate) fn delete_habit(id: String, store: tauri::State<'_, TaskStore>) -> Result<bool, String> {
    store.delete_habit(&id)
}

#[tauri::command]
pub(crate) fn save_habit(
    id: Option<String>,
    title: String,
    icon: String,
    goal: i64,
    enabled: bool,
    weekdays: Vec<u8>,
    store: tauri::State<'_, TaskStore>,
) -> Result<Habit, String> {
    store.save_habit(id.as_deref(), &title, &icon, goal, enabled, weekdays)
}

#[tauri::command]
pub(crate) fn set_habit_day(
    habit_id: String,
    day: String,
    value: i64,
    store: tauri::State<'_, TaskStore>,
) -> Result<HabitEntry, String> {
    store.set_habit_day(&habit_id, &day, value)
}

#[tauri::command]
pub(crate) fn list_habit_entries(
    start_day: String,
    end_day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<HabitEntry>, String> {
    store.list_habit_entries(&start_day, &end_day)
}

#[tauri::command]
pub(crate) fn get_day_review(
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Option<DayReview>, String> {
    store.get_day_review(&day)
}

#[tauri::command]
pub(crate) fn save_day_review(
    day: String,
    impact: Option<u8>,
    energy: Option<u8>,
    reflection: String,
    next_day_capacity_min: Option<i64>,
    store: tauri::State<'_, TaskStore>,
) -> Result<DayReview, String> {
    store.save_day_review(&day, impact, energy, &reflection, next_day_capacity_min)
}

#[tauri::command]
pub(crate) fn set_next_day_capacity(
    day: String,
    capacity_min: i64,
    store: tauri::State<'_, TaskStore>,
) -> Result<DayReview, String> {
    store.set_next_day_capacity(&day, capacity_min)
}

#[tauri::command]
pub(crate) fn finish_day(
    day: String,
    start_ms: i64,
    end_ms: i64,
    impact: Option<u8>,
    energy: Option<u8>,
    reflection: String,
    next_day_capacity_min: Option<i64>,
    next_task_title: Option<String>,
    store: tauri::State<'_, TaskStore>,
) -> Result<DayReview, String> {
    store.finish_day(
        &day,
        start_ms,
        end_ms,
        impact,
        energy,
        &reflection,
        next_day_capacity_min,
        next_task_title.as_deref(),
    )
}

#[tauri::command]
pub(crate) fn list_archived_tasks(
    day: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<ArchivedTask>, String> {
    store.list_archived_tasks(&day)
}

#[tauri::command]
pub(crate) fn list_archived_tasks_for_project(
    project_id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Vec<ArchivedTask>, String> {
    store.list_archived_tasks_for_project(&project_id)
}

#[tauri::command]
pub(crate) fn restore_archived_task(
    id: String,
    store: tauri::State<'_, TaskStore>,
) -> Result<Task, String> {
    store.restore_archived_task(&id)
}
