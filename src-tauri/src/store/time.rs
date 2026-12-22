use super::tasks::read_task;
use super::TaskStore;
use crate::db::now_ms;
use crate::models::*;
use crate::validation::*;
use rusqlite::{params, Connection, OptionalExtension};

impl TaskStore {
    pub fn active_timer(&self) -> Result<Option<Timer>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        read_timer(&connection)
    }

    pub fn start_timer(&self, task_id: &str, day: &str) -> Result<Timer, String> {
        valid_day(day)?;
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND deleted_at IS NULL)",
                [task_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Tarefa não encontrada.".to_owned());
        }
        let now = now_ms()?;
        accumulate_timer(&transaction, now, day, None)?;
        let timer = Timer {
            task_id: task_id.to_owned(),
            started_at: now,
            start_day: Some(day.to_owned()),
        };
        let value = serde_json::to_string(&timer).map_err(|error| error.to_string())?;
        transaction
            .execute(
                "INSERT INTO app_state (key, value) VALUES ('active_timer', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [value],
            )
            .map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(timer)
    }

    pub fn stop_timer(&self, day: &str, day_start_ms: Option<i64>) -> Result<Option<Task>, String> {
        valid_day(day)?;
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let now = now_ms()?;
        let stopped = accumulate_timer(&transaction, now, day, day_start_ms)?;
        let task = match &stopped {
            Some(timer) => Some(read_task(&transaction, &timer.task_id)?),
            None => None,
        };
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(task)
    }

    pub fn time_for_day(&self, day: &str) -> Result<Vec<TaskTimeEntry>, String> {
        valid_day(day)?;
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection
            .prepare("SELECT task_id, ms FROM task_time WHERE day = ?1 AND ms > 0 ORDER BY task_id")
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([day], |row| {
                Ok(TaskTimeEntry {
                    task_id: row.get(0)?,
                    ms: row.get(1)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<_>>()
            .map_err(|error| error.to_string())
    }

    pub fn worklog_for_day(&self, day: &str) -> Result<Vec<WorklogEntry>, String> {
        valid_day(day)?;
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection
            .prepare(
                "SELECT time.task_id, task.title, project.title, time.ms,
                    task.deleted_at IS NOT NULL
                 FROM task_time time
                 JOIN tasks task ON task.id = time.task_id
                 JOIN projects project ON project.id = task.project_id
                 WHERE time.day = ?1 AND time.ms > 0
                 ORDER BY time.ms DESC, task.title ASC, time.task_id ASC",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([day], |row| {
                Ok(WorklogEntry {
                    task_id: row.get(0)?,
                    title: row.get(1)?,
                    project_title: row.get(2)?,
                    ms: row.get(3)?,
                    is_deleted: row.get(4)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<_>>()
            .map_err(|error| error.to_string())
    }
}

pub(super) fn read_timer(connection: &Connection) -> Result<Option<Timer>, String> {
    let value: Option<String> = connection
        .query_row(
            "SELECT value FROM app_state WHERE key = 'active_timer'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    match value {
        Some(value) => serde_json::from_str(&value)
            .map(Some)
            .map_err(|error| error.to_string()),
        None => Ok(None),
    }
}

pub(super) fn add_time_for_day(
    connection: &Connection,
    task_id: &str,
    day: &str,
    ms: i64,
) -> Result<(), String> {
    if ms <= 0 {
        return Ok(());
    }
    connection
        .execute(
            "INSERT INTO task_time (task_id, day, ms) VALUES (?1, ?2, ?3)
             ON CONFLICT(task_id, day) DO UPDATE SET ms = ms + excluded.ms",
            params![task_id, day, ms],
        )
        .map_err(|error| error.to_string())?;
    Ok(())
}

pub(super) fn accumulate_timer(
    connection: &Connection,
    now: i64,
    day: &str,
    day_start_ms: Option<i64>,
) -> Result<Option<Timer>, String> {
    let Some(timer) = read_timer(connection)? else {
        return Ok(None);
    };
    let elapsed = (now - timer.started_at).max(0);
    if elapsed > 0 {
        connection
            .execute(
                "UPDATE tasks SET time_spent = time_spent + ?1 WHERE id = ?2",
                params![elapsed, timer.task_id],
            )
            .map_err(|error| error.to_string())?;
        let start_day = timer.start_day.clone().unwrap_or_else(|| day.to_owned());
        let split = match (start_day == day, day_start_ms) {
            (false, Some(boundary)) => (boundary - timer.started_at).clamp(0, elapsed),
            _ => elapsed,
        };
        add_time_for_day(connection, &timer.task_id, &start_day, split)?;
        add_time_for_day(connection, &timer.task_id, day, elapsed - split)?;
    }
    connection
        .execute("DELETE FROM app_state WHERE key = 'active_timer'", [])
        .map_err(|error| error.to_string())?;
    Ok(Some(timer))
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
    fn timer_accumulates_time_and_survives_reopening() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let first = store.create("First").unwrap();
        let second = store.create("Second").unwrap();
        let day = "2026-12-10";
        let other_day = "2026-12-11";
        assert!(store.start_timer("missing", day).is_err());
        assert!(store.start_timer(&first.id, "10-12-2026").is_err());
        assert!(store.active_timer().unwrap().is_none());
        let started = store.start_timer(&first.id, day).unwrap();
        assert_eq!(started.task_id, first.id);
        assert_eq!(
            store.active_timer().unwrap().unwrap().task_id,
            first.id,
            "o temporizador fica guardado"
        );
        // Recua o início para não depender do relógio real.
        let backdated = serde_json::json!({
            "taskId": first.id,
            "startedAt": started.started_at - 4_000,
        })
        .to_string();
        store
            .connect()
            .unwrap()
            .execute(
                "UPDATE app_state SET value = ?1 WHERE key = 'active_timer'",
                [backdated],
            )
            .unwrap();
        let stopped = store.stop_timer(day, None).unwrap().unwrap();
        assert_eq!(stopped.id, first.id);
        assert!(stopped.time_spent >= 4_000);
        assert!(store.active_timer().unwrap().is_none());
        let day_entries = store.time_for_day(day).unwrap();
        assert_eq!(day_entries.len(), 1);
        assert_eq!(day_entries[0].task_id, first.id);
        assert!(day_entries[0].ms >= 4_000);
        assert!(store.time_for_day(other_day).unwrap().is_empty());
        assert!(store.time_for_day("2026-13-01").is_err());

        // Mudar de tarefa fecha a anterior e conta o tempo.
        let started_second = store.start_timer(&second.id, other_day).unwrap();
        let backdated_second = serde_json::json!({
            "taskId": second.id,
            "startedAt": started_second.started_at - 1_000,
        })
        .to_string();
        store
            .connect()
            .unwrap()
            .execute(
                "UPDATE app_state SET value = ?1 WHERE key = 'active_timer'",
                [backdated_second],
            )
            .unwrap();
        let stopped_second = store.stop_timer(other_day, None).unwrap().unwrap();
        assert!(stopped_second.time_spent >= 1_000);
        let other_entries = store.time_for_day(other_day).unwrap();
        assert_eq!(other_entries.len(), 1);
        assert_eq!(other_entries[0].task_id, second.id);
        let first_again = store
            .list()
            .unwrap()
            .into_iter()
            .find(|task| task.id == first.id)
            .unwrap();
        assert!(first_again.time_spent >= 4_000);
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.time_for_day(day).unwrap().len(), 1);
        let running = reopened.start_timer(&first.id, day).unwrap();
        drop(reopened);
        let restarted = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            restarted.active_timer().unwrap().unwrap().task_id,
            running.task_id
        );
        drop(restarted);
        cleanup(&path);
    }
    #[test]
    fn timer_splits_time_across_the_logical_day_boundary() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Late").unwrap();
        let now = crate::db::now_ms().unwrap();
        let boundary = now - 3_000;
        let started_at = now - 8_000;
        let stored = serde_json::json!({
            "taskId": task.id,
            "startedAt": started_at,
            "startDay": "2026-12-10",
        })
        .to_string();
        store
            .connect()
            .unwrap()
            .execute(
                "INSERT INTO app_state (key, value) VALUES ('active_timer', ?1)",
                [stored],
            )
            .unwrap();
        let stopped = store
            .stop_timer("2026-12-11", Some(boundary))
            .unwrap()
            .unwrap();
        assert!(stopped.time_spent >= 7_800);
        let first_day = store.time_for_day("2026-12-10").unwrap();
        let second_day = store.time_for_day("2026-12-11").unwrap();
        assert_eq!(first_day.len(), 1);
        assert_eq!(second_day.len(), 1);
        assert!(
            first_day[0].ms >= 4_700,
            "antes da meia-noite: {}",
            first_day[0].ms
        );
        assert!(
            (2_900..=3_200).contains(&second_day[0].ms),
            "depois da meia-noite: {}",
            second_day[0].ms
        );
        assert_eq!(first_day[0].ms + second_day[0].ms, stopped.time_spent);

        // Sem fronteira (ou no mesmo dia), todo o tempo fica no dia de paragem.
        let mut connection = store.connect().unwrap();
        let transaction = connection.transaction().unwrap();
        let legacy = serde_json::json!({
            "taskId": task.id,
            "startedAt": started_at,
        })
        .to_string();
        transaction
            .execute(
                "INSERT INTO app_state (key, value) VALUES ('active_timer', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [legacy],
            )
            .unwrap();
        transaction.commit().unwrap();
        let legacy_stop = store.stop_timer("2026-12-12", None).unwrap().unwrap();
        let legacy_day = store.time_for_day("2026-12-12").unwrap();
        assert_eq!(legacy_day.len(), 1);
        assert!(legacy_day[0].ms >= 7_800);
        assert_eq!(
            legacy_day[0].ms,
            legacy_stop.time_spent - stopped.time_spent
        );
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn worklog_lists_the_day_across_projects_and_keeps_deleted_tasks() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Casa").unwrap();
        let inbox_task = store.create("Inbox task").unwrap();
        let home_task = store.create_in_project("Home task", &project.id).unwrap();
        let later = store.create_in_project("Later", &project.id).unwrap();
        let day = "2026-12-10";
        let other_day = "2026-12-11";
        assert!(store.worklog_for_day("10/12/2026").is_err());
        for (task_id, started_at) in [
            (&inbox_task.id, 5_000),
            (&home_task.id, 2_000),
            (&later.id, 7_000),
        ] {
            let timer = store.start_timer(task_id, day).unwrap();
            let backdated = serde_json::json!({
                "taskId": task_id,
                "startedAt": timer.started_at - started_at,
            })
            .to_string();
            store
                .connect()
                .unwrap()
                .execute(
                    "UPDATE app_state SET value = ?1 WHERE key = 'active_timer'",
                    [backdated],
                )
                .unwrap();
            store.stop_timer(day, None).unwrap();
        }
        let entries = store.worklog_for_day(day).unwrap();
        let ids: Vec<&str> = entries.iter().map(|entry| entry.task_id.as_str()).collect();
        assert_eq!(
            ids,
            vec![
                later.id.as_str(),
                inbox_task.id.as_str(),
                home_task.id.as_str()
            ]
        );
        assert_eq!(entries[0].project_title, "Casa");
        assert_eq!(entries[1].project_title, "Inbox");
        assert!(entries[0].ms >= 7_000);
        assert!(store.worklog_for_day(other_day).unwrap().is_empty());

        store.delete(&home_task.id).unwrap();
        let with_deleted = store.worklog_for_day(day).unwrap();
        assert!(
            with_deleted
                .iter()
                .find(|entry| entry.task_id == home_task.id)
                .unwrap()
                .is_deleted
        );
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.worklog_for_day(day).unwrap().len(), 3);
        drop(reopened);
        cleanup(&path);
    }
}
