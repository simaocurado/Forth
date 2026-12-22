use super::migrations::*;
use rusqlite::Connection;

pub(super) fn initialize(connection: &Connection) -> Result<(), Box<dyn std::error::Error>> {
    let version: i64 = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    match version {
        0 => {
            connection.execute_batch(
                "BEGIN;
                 CREATE TABLE projects (
                   id TEXT PRIMARY KEY NOT NULL,
                   title TEXT NOT NULL,
                   order_key INTEGER NOT NULL,
                   is_enable_backlog INTEGER NOT NULL DEFAULT 0 CHECK (is_enable_backlog IN (0, 1))
                 );
                 INSERT INTO projects (id, title, order_key)
                   VALUES ('INBOX_PROJECT', 'Inbox', 0);
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY NOT NULL,
                   title TEXT NOT NULL,
                   created INTEGER NOT NULL,
                   is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
                   done_on INTEGER,
                   deleted_at INTEGER,
                   delete_group TEXT,
                   order_key INTEGER NOT NULL,
                   project_id TEXT NOT NULL REFERENCES projects(id),
                   parent_id TEXT REFERENCES tasks(id),
                   is_backlog INTEGER NOT NULL DEFAULT 0 CHECK (is_backlog IN (0, 1)),
                   due_day TEXT,
                   due_with_time INTEGER
                 );
                 CREATE INDEX tasks_project_order ON tasks(project_id, order_key DESC);
                 CREATE INDEX tasks_parent_order ON tasks(parent_id, order_key ASC);
                 CREATE INDEX tasks_due_day ON tasks(due_day) WHERE deleted_at IS NULL;
                 CREATE INDEX tasks_due_with_time ON tasks(due_with_time) WHERE deleted_at IS NULL;
                 CREATE TABLE app_state (
                   key TEXT PRIMARY KEY NOT NULL,
                   value TEXT NOT NULL
                 );
                 INSERT INTO app_state (key, value)
                   VALUES ('active_project_id', 'INBOX_PROJECT');
                 PRAGMA user_version = 8;
                 COMMIT;",
            )?;
        }
        1 => {
            connection.execute_batch(
                "BEGIN;
                 ALTER TABLE tasks ADD COLUMN done_on INTEGER;
                 ALTER TABLE tasks ADD COLUMN deleted_at INTEGER;
                 ALTER TABLE tasks ADD COLUMN order_key INTEGER NOT NULL DEFAULT 0;
                 UPDATE tasks SET order_key = rowid;
                 PRAGMA user_version = 2;
                 COMMIT;",
            )?;
            migrate_v2_to_v3(&connection)?;
            migrate_v3_to_v4(&connection)?;
            migrate_v4_to_v5(&connection)?;
            migrate_v5_to_v6(&connection)?;
            migrate_v6_to_v7(&connection)?;
            migrate_v7_to_v8(&connection)?;
        }
        2 => {
            migrate_v2_to_v3(&connection)?;
            migrate_v3_to_v4(&connection)?;
            migrate_v4_to_v5(&connection)?;
            migrate_v5_to_v6(&connection)?;
            migrate_v6_to_v7(&connection)?;
            migrate_v7_to_v8(&connection)?;
        }
        3 => {
            migrate_v3_to_v4(&connection)?;
            migrate_v4_to_v5(&connection)?;
            migrate_v5_to_v6(&connection)?;
            migrate_v6_to_v7(&connection)?;
            migrate_v7_to_v8(&connection)?;
        }
        4 => {
            migrate_v4_to_v5(&connection)?;
            migrate_v5_to_v6(&connection)?;
            migrate_v6_to_v7(&connection)?;
            migrate_v7_to_v8(&connection)?;
        }
        5 => {
            migrate_v5_to_v6(&connection)?;
            migrate_v6_to_v7(&connection)?;
            migrate_v7_to_v8(&connection)?;
        }
        6 => {
            migrate_v6_to_v7(&connection)?;
            migrate_v7_to_v8(&connection)?;
        }
        7 => migrate_v7_to_v8(&connection)?,
        8 => {}
        9 => {}
        10 => {}
        11 => {}
        12 => {}
        13 => {}
        14 => {}
        15 => {}
        16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 => {}
        other => return Err(format!("Versão da base de dados não suportada: {other}").into()),
    }
    if version < 9 {
        migrate_v8_to_v9(&connection)?;
    }
    if version < 10 {
        migrate_v9_to_v10(&connection)?;
    }
    if version < 11 {
        migrate_v10_to_v11(&connection)?;
    }
    if version < 12 {
        migrate_v11_to_v12(&connection)?;
    }
    if version < 13 {
        migrate_v12_to_v13(&connection)?;
    }
    if version < 14 {
        migrate_v13_to_v14(&connection)?;
    }
    if version < 15 {
        migrate_v14_to_v15(&connection)?;
    }
    if version < 16 {
        migrate_v15_to_v16(&connection)?;
    }
    if version < 17 {
        migrate_v16_to_v17(&connection)?;
    }
    if version < 18 {
        migrate_v17_to_v18(&connection)?;
    }
    if version < 19 {
        migrate_v18_to_v19(&connection)?;
    }
    if version < 20 {
        migrate_v19_to_v20(&connection)?;
    }
    if version < 21 {
        migrate_v20_to_v21(&connection)?;
    }
    if version < 22 {
        migrate_v21_to_v22(&connection)?;
    }
    if version < 23 {
        migrate_v22_to_v23(&connection)?;
    }
    if version < 24 {
        migrate_v23_to_v24(&connection)?;
    }
    if version < 25 {
        migrate_v24_to_v25(&connection)?;
    }
    if version < 26 {
        migrate_v25_to_v26(&connection)?;
    }
    Ok(())
}
