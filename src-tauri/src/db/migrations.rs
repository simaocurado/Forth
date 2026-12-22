use crate::db::now_ms;
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

pub(crate) fn migrate_v2_to_v3(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE projects (
           id TEXT PRIMARY KEY NOT NULL,
           title TEXT NOT NULL,
           order_key INTEGER NOT NULL
         );
         INSERT INTO projects (id, title, order_key)
           VALUES ('INBOX_PROJECT', 'Inbox', 0);
         CREATE TABLE tasks_v3 (
           id TEXT PRIMARY KEY NOT NULL,
           title TEXT NOT NULL,
           created INTEGER NOT NULL,
           is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
           done_on INTEGER,
           deleted_at INTEGER,
           order_key INTEGER NOT NULL,
           project_id TEXT NOT NULL REFERENCES projects(id)
         );
         INSERT INTO tasks_v3
           (id, title, created, is_done, done_on, deleted_at, order_key, project_id)
           SELECT id, title, created, is_done, done_on, deleted_at, order_key, 'INBOX_PROJECT'
           FROM tasks;
         DROP TABLE tasks;
         ALTER TABLE tasks_v3 RENAME TO tasks;
         CREATE INDEX tasks_project_order ON tasks(project_id, order_key DESC);
         PRAGMA user_version = 3;
         COMMIT;",
    )
}

pub(crate) fn migrate_v3_to_v4(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE app_state (
           key TEXT PRIMARY KEY NOT NULL,
           value TEXT NOT NULL
         );
         INSERT INTO app_state (key, value)
           VALUES ('active_project_id', 'INBOX_PROJECT');
         PRAGMA user_version = 4;
         COMMIT;",
    )
}

pub(crate) fn migrate_v4_to_v5(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN parent_id TEXT REFERENCES tasks(id);
         ALTER TABLE tasks ADD COLUMN delete_group TEXT;
         CREATE INDEX tasks_parent_order ON tasks(parent_id, order_key ASC);
         PRAGMA user_version = 5;
         COMMIT;",
    )
}

pub(crate) fn migrate_v5_to_v6(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE projects ADD COLUMN is_enable_backlog INTEGER NOT NULL DEFAULT 0
           CHECK (is_enable_backlog IN (0, 1));
         ALTER TABLE tasks ADD COLUMN is_backlog INTEGER NOT NULL DEFAULT 0
           CHECK (is_backlog IN (0, 1));
         PRAGMA user_version = 6;
         COMMIT;",
    )
}

pub(crate) fn migrate_v6_to_v7(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN due_day TEXT;
         CREATE INDEX tasks_due_day ON tasks(due_day) WHERE deleted_at IS NULL;
         PRAGMA user_version = 7;
         COMMIT;",
    )
}

pub(crate) fn migrate_v7_to_v8(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN due_with_time INTEGER;
         CREATE INDEX tasks_due_with_time ON tasks(due_with_time) WHERE deleted_at IS NULL;
         PRAGMA user_version = 8;
         COMMIT;",
    )
}

pub(crate) fn migrate_v8_to_v9(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN notes TEXT NOT NULL DEFAULT '';
         PRAGMA user_version = 9;
         COMMIT;",
    )
}

pub(crate) fn migrate_v9_to_v10(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE tags (
           id TEXT PRIMARY KEY NOT NULL,
           title TEXT NOT NULL,
           created INTEGER NOT NULL
         );
         CREATE UNIQUE INDEX tags_title_nocase ON tags(title COLLATE NOCASE);
         CREATE TABLE task_tags (
           task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
           tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
           PRIMARY KEY (task_id, tag_id)
         );
         CREATE INDEX task_tags_tag ON task_tags(tag_id);
         PRAGMA user_version = 10;
         COMMIT;",
    )
}

pub(crate) fn migrate_v10_to_v11(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN time_spent INTEGER NOT NULL DEFAULT 0;
         PRAGMA user_version = 11;
         COMMIT;",
    )
}

pub(crate) fn migrate_v11_to_v12(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE task_time (
           task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
           day TEXT NOT NULL,
           ms INTEGER NOT NULL DEFAULT 0,
           PRIMARY KEY (task_id, day)
         );
         PRAGMA user_version = 12;
         COMMIT;",
    )
}

pub(crate) fn migrate_v12_to_v13(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN time_estimate INTEGER;
         PRAGMA user_version = 13;
         COMMIT;",
    )
}

pub(crate) fn migrate_v13_to_v14(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE projects ADD COLUMN is_hidden_from_menu INTEGER NOT NULL DEFAULT 0
           CHECK (is_hidden_from_menu IN (0, 1));
         PRAGMA user_version = 14;
         COMMIT;",
    )
}

pub(crate) fn migrate_v14_to_v15(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE project_folders (
           id TEXT PRIMARY KEY NOT NULL,
           title TEXT NOT NULL,
           order_key INTEGER NOT NULL,
           parent_id TEXT REFERENCES project_folders(id)
         );
         CREATE INDEX project_folders_parent ON project_folders(parent_id, order_key ASC);
         ALTER TABLE projects ADD COLUMN folder_id TEXT REFERENCES project_folders(id);
         PRAGMA user_version = 15;
         COMMIT;",
    )
}

pub(crate) fn migrate_v15_to_v16(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE saved_views (
           id TEXT PRIMARY KEY NOT NULL,
           title TEXT NOT NULL,
           layout TEXT NOT NULL CHECK (layout IN ('list', 'board')),
           order_key INTEGER NOT NULL,
           sections_json TEXT NOT NULL
         );
         CREATE INDEX saved_views_order ON saved_views(order_key ASC);
         PRAGMA user_version = 16;
         COMMIT;",
    )
}

pub(crate) fn migrate_v16_to_v17(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE saved_views ADD COLUMN cols INTEGER NOT NULL DEFAULT 3 CHECK (cols BETWEEN 2 AND 4);
         PRAGMA user_version = 17;
         COMMIT;",
    )
}

pub(crate) fn migrate_v17_to_v18(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE projects ADD COLUMN is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1));
         ALTER TABLE projects ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1));
         ALTER TABLE projects ADD COLUMN completed_at INTEGER;
         ALTER TABLE projects ADD COLUMN icon TEXT;
         ALTER TABLE projects ADD COLUMN color TEXT;
         ALTER TABLE projects ADD COLUMN notes TEXT NOT NULL DEFAULT '';
         PRAGMA user_version = 18;
         COMMIT;",
    )
}

pub(crate) fn migrate_v18_to_v19(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE habits (
           id TEXT PRIMARY KEY NOT NULL,
           title TEXT NOT NULL,
           icon TEXT NOT NULL DEFAULT 'check_circle',
           goal INTEGER NOT NULL DEFAULT 1 CHECK (goal BETWEEN 1 AND 9999),
           enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
           weekdays_json TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]'
         );
         CREATE TABLE habit_entries (
           habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
           day TEXT NOT NULL,
           value INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0),
           PRIMARY KEY (habit_id, day)
         );
         CREATE TABLE day_reviews (
           day TEXT PRIMARY KEY NOT NULL,
           impact INTEGER CHECK (impact BETWEEN 1 AND 5),
           energy INTEGER CHECK (energy BETWEEN 1 AND 5),
           reflection TEXT NOT NULL DEFAULT '',
           next_day_capacity_min INTEGER CHECK (next_day_capacity_min BETWEEN 0 AND 1440),
           finished_at INTEGER NOT NULL
         );
         PRAGMA user_version = 19;
         COMMIT;",
    )
}

pub(crate) fn migrate_v19_to_v20(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE IF NOT EXISTS repeat_rules (
           id TEXT PRIMARY KEY NOT NULL,
           task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
           payload TEXT NOT NULL
         );
         PRAGMA user_version = 20;
         COMMIT;",
    )
}

pub(crate) fn migrate_v20_to_v21(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN archived_day TEXT;
         CREATE INDEX tasks_archived_day ON tasks(archived_day) WHERE archived_day IS NOT NULL;
         PRAGMA user_version = 21;
         COMMIT;",
    )
}

pub(crate) fn migrate_v21_to_v22(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE IF NOT EXISTS task_deadlines (
           task_id TEXT PRIMARY KEY NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
           day TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS task_attachments (
           id TEXT PRIMARY KEY NOT NULL,
           task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
           name TEXT NOT NULL,
           mime_type TEXT NOT NULL,
           bytes BLOB NOT NULL,
           created INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS task_attachments_task ON task_attachments(task_id, created);
         PRAGMA user_version = 22;
         COMMIT;",
    )
}

pub(crate) fn migrate_v22_to_v23(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE IF NOT EXISTS idea_attachments (
           id TEXT PRIMARY KEY NOT NULL,
           name TEXT NOT NULL,
           mime_type TEXT NOT NULL,
           bytes BLOB NOT NULL,
           created INTEGER NOT NULL
         );
         PRAGMA user_version = 23;
         COMMIT;",
    )
}

pub(crate) fn migrate_v23_to_v24(connection: &Connection) -> rusqlite::Result<()> {
    let transaction = connection.unchecked_transaction()?;
    transaction.execute_batch(
        "CREATE TABLE idea_notes (
           id TEXT PRIMARY KEY NOT NULL,
           title TEXT NOT NULL,
           body TEXT NOT NULL,
           created INTEGER NOT NULL,
           updated INTEGER NOT NULL
         );
         ALTER TABLE idea_attachments ADD COLUMN note_id TEXT REFERENCES idea_notes(id) ON DELETE CASCADE;
         CREATE INDEX idea_attachments_note ON idea_attachments(note_id, created);",
    )?;
    let legacy_text: Option<String> = transaction
        .query_row(
            "SELECT value FROM app_state WHERE key = 'idea_text'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    let legacy_files: i64 = transaction.query_row(
        "SELECT COUNT(*) FROM idea_attachments WHERE note_id IS NULL",
        [],
        |row| row.get(0),
    )?;
    if legacy_text.as_deref().is_some_and(|text| !text.is_empty()) || legacy_files > 0 {
        let id = Uuid::now_v7().to_string();
        let now = now_ms().map_err(|_| rusqlite::Error::InvalidQuery)?;
        transaction.execute(
            "INSERT INTO idea_notes (id, title, body, created, updated) VALUES (?1, 'Primeira ideia', ?2, ?3, ?3)",
            params![id, legacy_text.unwrap_or_default(), now],
        )?;
        transaction.execute(
            "UPDATE idea_attachments SET note_id = ?1 WHERE note_id IS NULL",
            [&id],
        )?;
        transaction.execute("DELETE FROM app_state WHERE key = 'idea_text'", [])?;
    }
    transaction.pragma_update(None, "user_version", 24)?;
    transaction.commit()
}

pub(crate) fn migrate_v24_to_v25(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         CREATE TABLE IF NOT EXISTS calendar_blocks (
           id TEXT PRIMARY KEY NOT NULL,
           title TEXT NOT NULL,
           day TEXT,
           weekday INTEGER CHECK (weekday BETWEEN 0 AND 6),
           start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
           end_minute INTEGER NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
           source TEXT NOT NULL DEFAULT 'local',
           external_uid TEXT,
           CHECK ((day IS NULL) != (weekday IS NULL)),
           CHECK (end_minute > start_minute)
         );
         CREATE INDEX IF NOT EXISTS calendar_blocks_day ON calendar_blocks(day);
         CREATE INDEX IF NOT EXISTS calendar_blocks_weekday ON calendar_blocks(weekday);
         PRAGMA user_version = 25;
         COMMIT;",
    )
}

pub(crate) fn migrate_v25_to_v26(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE project_folders ADD COLUMN color TEXT;
         PRAGMA user_version = 26;
         COMMIT;",
    )
}
