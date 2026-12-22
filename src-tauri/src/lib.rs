mod commands;
mod db;
mod models;
mod repeat;
mod store;
#[cfg(test)]
mod test_support;
mod validation;

use store::TaskStore;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let path = app.path().app_data_dir()?.join("tasks.sqlite3");
            app.manage(TaskStore::new(path)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::backend_status,
            commands::tasks::list_tasks,
            commands::tasks::list_today_tasks,
            commands::tags::list_tag_tasks,
            commands::tasks::search_tasks,
            commands::tasks::set_task_notes,
            commands::tasks::get_task_deadline,
            commands::tasks::set_task_deadline,
            commands::tasks::archive_completed_tasks,
            commands::tasks::list_task_attachments,
            commands::tasks::add_task_attachment,
            commands::tasks::read_task_attachment,
            commands::tasks::delete_task_attachment,
            commands::ideas::get_idea_text,
            commands::ideas::save_idea_text,
            commands::ideas::list_idea_attachments,
            commands::ideas::add_idea_attachment,
            commands::ideas::read_idea_attachment,
            commands::ideas::delete_idea_attachment,
            commands::ideas::list_idea_notes,
            commands::ideas::list_calendar_blocks,
            commands::ideas::save_calendar_block,
            commands::ideas::delete_calendar_block,
            commands::ideas::create_idea_note,
            commands::ideas::save_idea_note,
            commands::ideas::delete_idea_note,
            commands::ideas::list_idea_note_attachments,
            commands::ideas::add_idea_note_attachment,
            commands::ideas::delete_idea_note_attachment,
            commands::tasks::set_time_estimate,
            commands::tags::list_tags,
            commands::tags::create_tag,
            commands::tags::delete_tag,
            commands::tags::rename_tag,
            commands::tags::get_active_tag,
            commands::tags::set_active_tag,
            commands::tags::set_task_tags,
            commands::time::get_timer,
            commands::time::start_timer,
            commands::time::stop_timer,
            commands::time::list_time_for_day,
            commands::time::list_worklog,
            commands::backup::export_backup,
            commands::backup::list_backups,
            commands::backup::import_backup,
            commands::tasks::create_task,
            commands::tasks::create_task_for_today,
            commands::tasks::create_subtask,
            commands::tasks::create_subtask_for_today,
            commands::tasks::duplicate_task,
            commands::projects::list_projects,
            commands::projects::list_archived_projects,
            commands::habits::list_habits,
            commands::habits::delete_habit,
            commands::habits::save_habit,
            commands::habits::set_habit_day,
            commands::habits::list_habit_entries,
            commands::habits::get_day_review,
            commands::habits::save_day_review,
            commands::habits::set_next_day_capacity,
            commands::habits::finish_day,
            commands::habits::list_archived_tasks,
            commands::habits::list_archived_tasks_for_project,
            commands::habits::restore_archived_task,
            commands::projects::project_details,
            commands::projects::project_history,
            commands::projects::update_project_details,
            commands::projects::set_project_status,
            commands::projects::create_project,
            commands::projects::rename_project,
            commands::projects::delete_project,
            commands::projects::set_project_backlog_enabled,
            commands::projects::set_project_hidden,
            commands::projects::list_project_folders,
            commands::projects::create_project_folder,
            commands::projects::rename_project_folder,
            commands::projects::update_project_folder,
            commands::projects::delete_project_folder,
            commands::projects::set_project_folder,
            commands::projects::move_project,
            commands::projects::move_project_folder,
            commands::saved_views::list_saved_views,
            commands::saved_views::save_view,
            commands::saved_views::move_saved_view,
            commands::saved_views::delete_view,
            commands::saved_views::create_view_task,
            commands::saved_views::set_view_task_done,
            commands::saved_views::move_view_task,
            commands::get_active_project,
            commands::get_day_start,
            commands::set_day_start,
            commands::set_active_project,
            commands::tasks::update_task_title,
            commands::tasks::set_task_due_day,
            commands::tasks::set_task_due_with_time,
            commands::tasks::schedule_task_for_today,
            commands::tasks::set_task_done,
            commands::tasks::get_repeat_rule,
            commands::tasks::save_repeat_rule,
            commands::tasks::delete_repeat_rule,
            commands::tasks::move_task,
            commands::tasks::move_today_task,
            commands::tasks::move_task_to_project,
            commands::tasks::set_task_backlog,
            commands::tasks::promote_subtask,
            commands::tasks::nest_task,
            commands::tasks::delete_task,
            commands::tasks::restore_task
        ])
        .run(tauri::generate_context!())
        .expect("falha ao iniciar Forth");
}
