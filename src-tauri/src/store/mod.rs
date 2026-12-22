use crate::models::TODAY_CONTEXT_ID;
use rusqlite::{params, Connection, OptionalExtension};
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

pub(crate) mod backup;
mod habits;
mod ideas;
mod projects;
mod saved_views;
mod search;
mod tags;
mod tasks;
mod time;

pub struct TaskStore {
    path: PathBuf,
}

impl TaskStore {
    pub fn new(path: PathBuf) -> Result<Self, Box<dyn std::error::Error>> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }

        let store = Self { path };
        let connection = store.connect()?;
        crate::db::initialize(&connection)?;
        Ok(store)
    }

    pub(crate) fn connect(&self) -> rusqlite::Result<Connection> {
        let connection = Connection::open(&self.path)?;
        connection.busy_timeout(Duration::from_secs(5))?;
        connection.pragma_update(None, "foreign_keys", "ON")?;
        Ok(connection)
    }

    pub fn active_project_id(&self) -> rusqlite::Result<String> {
        let connection = self.connect()?;
        connection.query_row(
            "SELECT value FROM app_state WHERE key = 'active_project_id'",
            [],
            |row| row.get(0),
        )
    }

    pub fn day_start(&self) -> rusqlite::Result<String> {
        let connection = self.connect()?;
        Ok(connection
            .query_row(
                "SELECT value FROM app_state WHERE key = 'day_start'",
                [],
                |row| row.get(0),
            )
            .optional()?
            .unwrap_or_else(|| "00:00".to_owned()))
    }

    pub fn set_day_start(&self, time: &str) -> Result<String, String> {
        let bytes = time.as_bytes();
        if bytes.len() != 5
            || bytes[2] != b':'
            || ![0, 1, 3, 4]
                .iter()
                .all(|index| bytes[*index].is_ascii_digit())
            || time[0..2].parse::<u8>().unwrap_or(24) > 23
            || time[3..5].parse::<u8>().unwrap_or(60) > 59
        {
            return Err("O início do dia deve ter o formato HH:MM.".to_owned());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection
            .execute(
                "INSERT INTO app_state (key, value) VALUES ('day_start', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [time],
            )
            .map_err(|error| error.to_string())?;
        Ok(time.to_owned())
    }

    pub fn set_active_project_id(&self, project_id: &str) -> Result<String, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE app_state SET value = ?1 WHERE key = 'active_project_id'
                 AND (?2 OR EXISTS (SELECT 1 FROM projects WHERE id = ?1 AND is_archived = 0))",
                params![project_id, project_id == TODAY_CONTEXT_ID],
            )
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Projeto não encontrado.".to_owned());
        }
        Ok(project_id.to_owned())
    }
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
    fn day_start_is_validated_and_persists_without_changing_tasks() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        assert_eq!(store.day_start().unwrap(), "00:00");
        let task = store.create("Early task").unwrap();
        for invalid in ["4:00", "24:00", "04:60", "04:0", "abcde", ""] {
            assert!(store.set_day_start(invalid).is_err());
        }
        assert_eq!(store.day_start().unwrap(), "00:00");
        assert_eq!(store.set_day_start("04:30").unwrap(), "04:30");
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.day_start().unwrap(), "04:30");
        assert_eq!(reopened.list().unwrap().len(), 1);
        assert_eq!(reopened.list().unwrap()[0].id, task.id);
        drop(reopened);
        cleanup(&path);
    }
}
