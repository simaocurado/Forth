use rusqlite::Connection;
use std::time::{SystemTime, UNIX_EPOCH};

mod migrations;
mod schema;

#[cfg(test)]
pub(crate) use migrations::migrate_v23_to_v24;

pub(crate) fn initialize(connection: &Connection) -> Result<(), Box<dyn std::error::Error>> {
    schema::initialize(connection)
}

pub(crate) fn now_ms() -> Result<i64, String> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    #![allow(unused_imports)]
    use super::*;
    use crate::models::*;
    use crate::repeat::next_day as next_repeat_day;
    use crate::store::backup::{read_backup_document, validate_backup, write_backup_document};
    use crate::store::TaskStore;
    use crate::test_support::{cleanup, test_path};
    use rusqlite::Connection;
    #[test]
    fn existing_version_one_database_is_migrated_without_losing_tasks() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE tasks (
                   id TEXT PRIMARY KEY NOT NULL,
                   title TEXT NOT NULL,
                   created INTEGER NOT NULL,
                   is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1))
                 );
                 INSERT INTO tasks VALUES ('old-id', 'Existing task', 1000, 0);
                 PRAGMA user_version = 1;",
            )
            .unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        assert_eq!(migrated.list().unwrap()[0].title, "Existing task");
        assert_eq!(migrated.list().unwrap()[0].done_on, None);
        assert_eq!(migrated.list().unwrap()[0].project_id, INBOX_PROJECT_ID);
        migrated.create("New task").unwrap();
        assert_eq!(migrated.list().unwrap()[0].title, "New task");
        drop(migrated);
        cleanup(&path);
    }
    #[test]
    fn version_sixteen_views_gain_column_count_without_losing_sections() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let section = SavedViewSection {
            id: "first".into(),
            title: "A fazer".into(),
            included_tag_ids: vec![],
            excluded_tag_ids: vec![],
            is_parent_tasks_only: false,
            assigned_task_ids: vec![],
            task_order: vec![],
            project_ids: vec![],
            task_done_state: "all".into(),
            scheduled_state: "all".into(),
            backlog_state: "all".into(),
        };
        let view = store
            .save_view(None, "Kanban", "board", 2, vec![section.clone()])
            .unwrap();
        drop(store);
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "DROP TABLE idea_attachments;
                DROP TABLE idea_notes;
                DROP TABLE habit_entries;
                DROP TABLE habits;
                DROP TABLE day_reviews;
                DROP INDEX tasks_archived_day;
                ALTER TABLE tasks DROP COLUMN archived_day;
                ALTER TABLE saved_views DROP COLUMN cols;
                ALTER TABLE projects DROP COLUMN is_completed;
                ALTER TABLE projects DROP COLUMN is_archived;
                ALTER TABLE projects DROP COLUMN completed_at;
                ALTER TABLE projects DROP COLUMN icon;
                ALTER TABLE projects DROP COLUMN color;
                ALTER TABLE projects DROP COLUMN notes;
                ALTER TABLE project_folders DROP COLUMN color;
                PRAGMA user_version = 16;",
            )
            .unwrap();
        drop(connection);
        let reopened = TaskStore::new(path.clone()).unwrap();
        let migrated = reopened.list_saved_views().unwrap();
        assert_eq!(migrated.len(), 1);
        assert_eq!(migrated[0].id, view.id);
        assert_eq!(migrated[0].sections, vec![section]);
        assert_eq!(migrated[0].cols, 3);
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn version_eight_tasks_gain_empty_notes_without_losing_data() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection.execute_batch(
            "CREATE TABLE projects (id TEXT PRIMARY KEY, title TEXT NOT NULL, order_key INTEGER NOT NULL, is_enable_backlog INTEGER NOT NULL);
             INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0, 0);
             CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, created INTEGER NOT NULL, is_done INTEGER NOT NULL,
               done_on INTEGER, deleted_at INTEGER, delete_group TEXT, order_key INTEGER NOT NULL, project_id TEXT NOT NULL,
               parent_id TEXT, is_backlog INTEGER NOT NULL, due_day TEXT, due_with_time INTEGER);
             INSERT INTO tasks VALUES ('old-task', 'Antes da migração', 1, 0, NULL, NULL, NULL, 1, 'INBOX_PROJECT', NULL, 0, NULL, NULL);
             CREATE TABLE app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
             INSERT INTO app_state VALUES ('active_project_id', 'INBOX_PROJECT');
             PRAGMA user_version = 8;",
        ).unwrap();
        drop(connection);

        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.list_for_project(INBOX_PROJECT_ID).unwrap().remove(0);
        assert_eq!(task.id, "old-task");
        assert!(task.notes.is_empty());
        assert_eq!(
            store.set_task_notes(&task.id, "Nova nota").unwrap().notes,
            "Nova nota"
        );
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened.list_for_project(INBOX_PROJECT_ID).unwrap()[0].notes,
            "Nova nota"
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn version_two_tasks_are_moved_to_inbox() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE tasks (
                   id TEXT PRIMARY KEY NOT NULL,
                   title TEXT NOT NULL,
                   created INTEGER NOT NULL,
                   is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
                   done_on INTEGER,
                   deleted_at INTEGER,
                   order_key INTEGER NOT NULL
                 );
                 INSERT INTO tasks VALUES ('old-id', 'Existing task', 1000, 0, NULL, NULL, 1);
                 PRAGMA user_version = 2;",
            )
            .unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        assert_eq!(migrated.list().unwrap()[0].project_id, INBOX_PROJECT_ID);
        assert_eq!(migrated.list().unwrap()[0].title, "Existing task");
        assert_eq!(migrated.active_project_id().unwrap(), INBOX_PROJECT_ID);
        drop(migrated);
        cleanup(&path);
    }
    #[test]
    fn version_five_database_adds_disabled_backlog_without_losing_tasks() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection.execute_batch(
            "CREATE TABLE projects (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, order_key INTEGER NOT NULL);
             INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0);
             CREATE TABLE tasks (
               id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL,
               is_done INTEGER NOT NULL DEFAULT 0, done_on INTEGER, deleted_at INTEGER,
               delete_group TEXT, order_key INTEGER NOT NULL,
               project_id TEXT NOT NULL REFERENCES projects(id), parent_id TEXT REFERENCES tasks(id)
             );
             INSERT INTO tasks VALUES ('old-id', 'Existing', 1000, 0, NULL, NULL, NULL, 1, 'INBOX_PROJECT', NULL);
             CREATE TABLE app_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
             INSERT INTO app_state VALUES ('active_project_id', 'INBOX_PROJECT');
             PRAGMA user_version = 5;"
        ).unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        assert!(!migrated.list_projects().unwrap()[0].is_enable_backlog);
        let tasks = migrated.list_for_project(INBOX_PROJECT_ID).unwrap();
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].title, "Existing");
        assert!(!tasks[0].is_backlog);
        drop(migrated);
        let connection = Connection::open(&path).unwrap();
        assert_eq!(
            connection
                .query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))
                .unwrap(),
            26
        );
        drop(connection);
        cleanup(&path);
    }
    #[test]
    fn version_six_database_adds_due_day_without_changing_tasks() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection.execute_batch(
            "CREATE TABLE projects (
               id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, order_key INTEGER NOT NULL,
               is_enable_backlog INTEGER NOT NULL DEFAULT 0
             );
             INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0, 0);
             CREATE TABLE tasks (
               id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL,
               is_done INTEGER NOT NULL DEFAULT 0, done_on INTEGER, deleted_at INTEGER,
               delete_group TEXT, order_key INTEGER NOT NULL,
               project_id TEXT NOT NULL REFERENCES projects(id), parent_id TEXT REFERENCES tasks(id),
               is_backlog INTEGER NOT NULL DEFAULT 0
             );
             INSERT INTO tasks VALUES ('old-id', 'Existing', 1000, 0, NULL, NULL, NULL, 1, 'INBOX_PROJECT', NULL, 0);
             CREATE TABLE app_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
             INSERT INTO app_state VALUES ('active_project_id', 'INBOX_PROJECT');
             PRAGMA user_version = 6;"
        ).unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        let tasks = migrated.list_for_project(INBOX_PROJECT_ID).unwrap();
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].title, "Existing");
        assert!(tasks[0].due_day.is_none());
        assert_eq!(
            migrated
                .set_due_day("old-id", Some("2026-12-07"))
                .unwrap()
                .due_day
                .as_deref(),
            Some("2026-12-07")
        );
        drop(migrated);
        let connection = Connection::open(&path).unwrap();
        assert_eq!(
            connection
                .query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))
                .unwrap(),
            26
        );
        drop(connection);
        cleanup(&path);
    }
    #[test]
    fn version_seven_database_keeps_due_day_when_adding_scheduled_time() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection.execute_batch(
            "CREATE TABLE projects (
               id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, order_key INTEGER NOT NULL,
               is_enable_backlog INTEGER NOT NULL DEFAULT 0
             );
             INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0, 0);
             CREATE TABLE tasks (
               id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL,
               is_done INTEGER NOT NULL DEFAULT 0, done_on INTEGER, deleted_at INTEGER,
               delete_group TEXT, order_key INTEGER NOT NULL,
               project_id TEXT NOT NULL REFERENCES projects(id), parent_id TEXT REFERENCES tasks(id),
               is_backlog INTEGER NOT NULL DEFAULT 0, due_day TEXT
             );
             INSERT INTO tasks VALUES ('old-id', 'Existing', 1000, 0, NULL, NULL, NULL, 1, 'INBOX_PROJECT', NULL, 0, '2026-12-07');
             CREATE TABLE app_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
             INSERT INTO app_state VALUES ('active_project_id', 'INBOX_PROJECT');
             PRAGMA user_version = 7;"
        ).unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        let task = &migrated.list_for_project(INBOX_PROJECT_ID).unwrap()[0];
        assert_eq!(task.due_day.as_deref(), Some("2026-12-07"));
        assert_eq!(task.due_with_time, None);
        assert_eq!(
            migrated.list_for_today("2026-12-07", 0, 1).unwrap().len(),
            1
        );
        drop(migrated);
        cleanup(&path);
    }
    #[test]
    fn version_three_database_gets_a_persisted_active_project() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE projects (
                   id TEXT PRIMARY KEY NOT NULL,
                   title TEXT NOT NULL,
                   order_key INTEGER NOT NULL
                 );
                 INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0);
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY NOT NULL,
                   title TEXT NOT NULL,
                   created INTEGER NOT NULL,
                   is_done INTEGER NOT NULL DEFAULT 0,
                   done_on INTEGER,
                   deleted_at INTEGER,
                   order_key INTEGER NOT NULL,
                   project_id TEXT NOT NULL REFERENCES projects(id)
                 );
                 PRAGMA user_version = 3;",
            )
            .unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        assert_eq!(migrated.active_project_id().unwrap(), INBOX_PROJECT_ID);
        drop(migrated);
        cleanup(&path);
    }
    #[test]
    fn version_four_database_adds_subtask_relation_without_changing_tasks() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE projects (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, order_key INTEGER NOT NULL);
                 INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0);
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL,
                   is_done INTEGER NOT NULL, done_on INTEGER, deleted_at INTEGER,
                   order_key INTEGER NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id)
                 );
                 INSERT INTO tasks VALUES ('old-id', 'Existing task', 1000, 0, NULL, NULL, 1, 'INBOX_PROJECT');
                 CREATE TABLE app_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
                 INSERT INTO app_state VALUES ('active_project_id', 'INBOX_PROJECT');
                 PRAGMA user_version = 4;",
            )
            .unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        let tasks = migrated.list().unwrap();
        let task = &tasks[0];
        assert_eq!(task.title, "Existing task");
        assert_eq!(task.parent_id, None);
        drop(migrated);
        cleanup(&path);
    }
    #[test]
    fn version_ten_database_gains_time_spent_without_losing_tags() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE projects (
                   id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL,
                   order_key INTEGER NOT NULL,
                   is_enable_backlog INTEGER NOT NULL DEFAULT 0
                 );
                 INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0, 0);
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL,
                   is_done INTEGER NOT NULL DEFAULT 0, done_on INTEGER, deleted_at INTEGER,
                   delete_group TEXT, order_key INTEGER NOT NULL,
                   project_id TEXT NOT NULL REFERENCES projects(id),
                   parent_id TEXT REFERENCES tasks(id),
                   is_backlog INTEGER NOT NULL DEFAULT 0,
                   due_day TEXT, due_with_time INTEGER,
                   notes TEXT NOT NULL DEFAULT ''
                 );
                 INSERT INTO tasks (id, title, created, is_done, order_key, project_id)
                   VALUES ('old-task', 'Existing task', 1000, 0, 1, 'INBOX_PROJECT');
                 CREATE TABLE app_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
                 INSERT INTO app_state VALUES ('active_project_id', 'INBOX_PROJECT');
                 CREATE TABLE tags (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL);
                 INSERT INTO tags VALUES ('old-tag', 'Antiga', 900);
                 CREATE TABLE task_tags (
                   task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                   tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
                   PRIMARY KEY (task_id, tag_id)
                 );
                 INSERT INTO task_tags VALUES ('old-task', 'old-tag');
                 PRAGMA user_version = 10;",
            )
            .unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        let task = migrated.list().unwrap().pop().unwrap();
        assert_eq!(task.title, "Existing task");
        assert_eq!(task.time_spent, 0);
        assert_eq!(task.tags.len(), 1);
        assert_eq!(task.tags[0].title, "Antiga");
        let version: i64 = migrated
            .connect()
            .unwrap()
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 26);
        drop(migrated);
        cleanup(&path);
    }
    #[test]
    fn version_twelve_database_gains_time_estimate_without_losing_tasks() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE projects (
                   id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL,
                   order_key INTEGER NOT NULL,
                   is_enable_backlog INTEGER NOT NULL DEFAULT 0
                 );
                 INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0, 0);
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL,
                   is_done INTEGER NOT NULL DEFAULT 0, done_on INTEGER, deleted_at INTEGER,
                   delete_group TEXT, order_key INTEGER NOT NULL,
                   project_id TEXT NOT NULL REFERENCES projects(id),
                   parent_id TEXT REFERENCES tasks(id),
                   is_backlog INTEGER NOT NULL DEFAULT 0,
                   due_day TEXT, due_with_time INTEGER,
                   notes TEXT NOT NULL DEFAULT '',
                   time_spent INTEGER NOT NULL DEFAULT 0
                 );
                 INSERT INTO tasks (id, title, created, is_done, order_key, project_id, time_spent)
                   VALUES ('old-task', 'Existing task', 1000, 0, 1, 'INBOX_PROJECT', 4321);
                 CREATE TABLE app_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
                 INSERT INTO app_state VALUES ('active_project_id', 'INBOX_PROJECT');
                 CREATE TABLE tags (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL);
                 CREATE TABLE task_tags (
                   task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                   tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
                   PRIMARY KEY (task_id, tag_id)
                 );
                 CREATE TABLE task_time (
                   task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                   day TEXT NOT NULL, ms INTEGER NOT NULL DEFAULT 0,
                   PRIMARY KEY (task_id, day)
                 );
                 PRAGMA user_version = 12;",
            )
            .unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        let task = migrated.list().unwrap().pop().unwrap();
        assert_eq!(task.time_spent, 4321);
        assert_eq!(task.time_estimate, None);
        assert!(!migrated.list_projects().unwrap()[0].is_hidden_from_menu);
        assert!(migrated.list_project_folders().unwrap().is_empty());
        assert_eq!(migrated.list_projects().unwrap()[0].folder_id, None);
        let version: i64 = migrated
            .connect()
            .unwrap()
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 26);
        drop(migrated);
        cleanup(&path);
    }
    #[test]
    fn version_eleven_database_gains_daily_time_without_losing_tasks() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE projects (
                   id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL,
                   order_key INTEGER NOT NULL,
                   is_enable_backlog INTEGER NOT NULL DEFAULT 0
                 );
                 INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0, 0);
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL,
                   is_done INTEGER NOT NULL DEFAULT 0, done_on INTEGER, deleted_at INTEGER,
                   delete_group TEXT, order_key INTEGER NOT NULL,
                   project_id TEXT NOT NULL REFERENCES projects(id),
                   parent_id TEXT REFERENCES tasks(id),
                   is_backlog INTEGER NOT NULL DEFAULT 0,
                   due_day TEXT, due_with_time INTEGER,
                   notes TEXT NOT NULL DEFAULT '',
                   time_spent INTEGER NOT NULL DEFAULT 0
                 );
                 INSERT INTO tasks (id, title, created, is_done, order_key, project_id, time_spent)
                   VALUES ('old-task', 'Existing task', 1000, 0, 1, 'INBOX_PROJECT', 1234);
                 CREATE TABLE app_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
                 INSERT INTO app_state VALUES ('active_project_id', 'INBOX_PROJECT');
                 CREATE TABLE tags (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL);
                 CREATE TABLE task_tags (
                   task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                   tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
                   PRIMARY KEY (task_id, tag_id)
                 );
                 PRAGMA user_version = 11;",
            )
            .unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        let task = migrated.list().unwrap().pop().unwrap();
        assert_eq!(task.time_spent, 1234);
        assert!(migrated.time_for_day("2026-12-10").unwrap().is_empty());
        let version: i64 = migrated
            .connect()
            .unwrap()
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 26);
        drop(migrated);
        cleanup(&path);
    }
    #[test]
    fn version_nine_database_gains_tags_without_losing_tasks() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE projects (
                   id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL,
                   order_key INTEGER NOT NULL,
                   is_enable_backlog INTEGER NOT NULL DEFAULT 0
                 );
                 INSERT INTO projects VALUES ('INBOX_PROJECT', 'Inbox', 0, 0);
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL,
                   is_done INTEGER NOT NULL DEFAULT 0, done_on INTEGER, deleted_at INTEGER,
                   delete_group TEXT, order_key INTEGER NOT NULL,
                   project_id TEXT NOT NULL REFERENCES projects(id),
                   parent_id TEXT REFERENCES tasks(id),
                   is_backlog INTEGER NOT NULL DEFAULT 0,
                   due_day TEXT, due_with_time INTEGER,
                   notes TEXT NOT NULL DEFAULT ''
                 );
                 INSERT INTO tasks (id, title, created, is_done, order_key, project_id, notes)
                   VALUES ('old-task', 'Existing task', 1000, 0, 1, 'INBOX_PROJECT', 'Old notes');
                 CREATE TABLE app_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
                 INSERT INTO app_state VALUES ('active_project_id', 'INBOX_PROJECT');
                 PRAGMA user_version = 9;",
            )
            .unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        assert!(migrated.list_tags().unwrap().is_empty());
        let task = migrated.list().unwrap().pop().unwrap();
        assert_eq!(task.title, "Existing task");
        assert_eq!(task.notes, "Old notes");
        assert!(task.tags.is_empty());
        let version: i64 = migrated
            .connect()
            .unwrap()
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 26);
        drop(migrated);
        cleanup(&path);
    }
    #[test]
    fn version_twenty_five_database_adds_folder_color_without_losing_folders() {
        let path = test_path();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE project_folders (
                   id TEXT PRIMARY KEY NOT NULL,
                   title TEXT NOT NULL,
                   order_key INTEGER NOT NULL,
                   parent_id TEXT REFERENCES project_folders(id)
                 );
                 INSERT INTO project_folders VALUES ('folder-1', 'Trabalho', 1, NULL);
                 PRAGMA user_version = 25;",
            )
            .unwrap();
        drop(connection);

        let migrated = TaskStore::new(path.clone()).unwrap();
        let folders = migrated.list_project_folders().unwrap();
        assert_eq!(folders.len(), 1);
        assert_eq!(folders[0].id, "folder-1");
        assert_eq!(folders[0].title, "Trabalho");
        assert_eq!(folders[0].color, None);
        let updated = migrated
            .update_project_folder("folder-1", "Trabalho", Some("#b967d3"))
            .unwrap();
        assert_eq!(updated.color.as_deref(), Some("#b967d3"));
        drop(migrated);
        let connection = Connection::open(&path).unwrap();
        assert_eq!(
            connection
                .query_row("PRAGMA user_version", [], |row| row.get::<_, i64>(0))
                .unwrap(),
            26
        );
        drop(connection);
        cleanup(&path);
    }
}
