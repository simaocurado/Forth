use super::tags::attach_tags;
use super::tasks::{list_for_today_on, read_task};
use super::TaskStore;
use crate::db::now_ms;
use crate::models::*;
use crate::validation::*;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashSet;
use uuid::Uuid;

impl TaskStore {
    pub fn list_habits(&self) -> Result<Vec<Habit>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        read_habits(&connection)
    }

    pub fn delete_habit(&self, id: &str) -> Result<bool, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute("DELETE FROM habits WHERE id = ?1", [id])
            .map_err(|error| error.to_string())?;
        if changed == 0 {
            return Err("Hábito não encontrado.".into());
        }
        Ok(true)
    }

    pub fn save_habit(
        &self,
        id: Option<&str>,
        title: &str,
        icon: &str,
        goal: i64,
        enabled: bool,
        weekdays: Vec<u8>,
    ) -> Result<Habit, String> {
        let title = title.trim();
        if title.is_empty()
            || title.chars().count() > 100
            || icon.chars().count() > 80
            || !(1..=9999).contains(&goal)
            || weekdays.is_empty()
            || weekdays.iter().any(|day| *day > 6)
            || weekdays.iter().collect::<HashSet<_>>().len() != weekdays.len()
        {
            return Err("Hábito inválido.".into());
        }
        let updating = id.is_some();
        let id = id
            .map(str::to_owned)
            .unwrap_or_else(|| Uuid::now_v7().to_string());
        let connection = self.connect().map_err(|error| error.to_string())?;
        if let Some(existing) = connection
            .query_row("SELECT id FROM habits WHERE id = ?1", [&id], |row| {
                row.get::<_, String>(0)
            })
            .optional()
            .map_err(|error| error.to_string())?
        {
            if existing != id {
                return Err("Hábito não encontrado.".into());
            }
            connection.execute("UPDATE habits SET title = ?2, icon = ?3, goal = ?4, enabled = ?5, weekdays_json = ?6 WHERE id = ?1",
                params![id, title, icon, goal, enabled, serde_json::to_string(&weekdays).map_err(|error| error.to_string())?]).map_err(|error| error.to_string())?;
        } else if updating {
            return Err("Hábito não encontrado.".into());
        } else {
            connection.execute("INSERT INTO habits (id, title, icon, goal, enabled, weekdays_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![id, title, icon, goal, enabled, serde_json::to_string(&weekdays).map_err(|error| error.to_string())?]).map_err(|error| error.to_string())?;
        }
        Ok(Habit {
            id,
            title: title.into(),
            icon: icon.into(),
            goal,
            enabled,
            weekdays,
        })
    }

    pub fn set_habit_day(
        &self,
        habit_id: &str,
        day: &str,
        value: i64,
    ) -> Result<HabitEntry, String> {
        valid_day(day)?;
        if !(0..=9999).contains(&value) {
            return Err("Valor do hábito inválido.".into());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM habits WHERE id = ?1)",
                [habit_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Hábito não encontrado.".into());
        }
        connection.execute("INSERT INTO habit_entries (habit_id, day, value) VALUES (?1, ?2, ?3) ON CONFLICT(habit_id, day) DO UPDATE SET value = excluded.value",
            params![habit_id, day, value]).map_err(|error| error.to_string())?;
        Ok(HabitEntry {
            habit_id: habit_id.into(),
            day: day.into(),
            value,
        })
    }

    pub fn list_habit_entries(
        &self,
        start_day: &str,
        end_day: &str,
    ) -> Result<Vec<HabitEntry>, String> {
        valid_day(start_day)?;
        valid_day(end_day)?;
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection.prepare("SELECT habit_id, day, value FROM habit_entries WHERE day BETWEEN ?1 AND ?2 ORDER BY day, habit_id").map_err(|error| error.to_string())?;
        let rows = statement
            .query_map(params![start_day, end_day], |row| {
                Ok(HabitEntry {
                    habit_id: row.get(0)?,
                    day: row.get(1)?,
                    value: row.get(2)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())
    }

    pub fn get_day_review(&self, day: &str) -> Result<Option<DayReview>, String> {
        valid_day(day)?;
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection.query_row("SELECT day, impact, energy, reflection, next_day_capacity_min, finished_at FROM day_reviews WHERE day = ?1", [day],
            |row| Ok(DayReview { day: row.get(0)?, impact: row.get(1)?, energy: row.get(2)?, reflection: row.get(3)?, next_day_capacity_min: row.get(4)?, finished_at: row.get(5)? }))
            .optional().map_err(|error| error.to_string())
    }

    pub fn save_day_review(
        &self,
        day: &str,
        impact: Option<u8>,
        energy: Option<u8>,
        reflection: &str,
        next_day_capacity_min: Option<i64>,
    ) -> Result<DayReview, String> {
        valid_day(day)?;
        if impact.is_some_and(|value| !(1..=5).contains(&value))
            || energy.is_some_and(|value| !(1..=5).contains(&value))
            || reflection.chars().count() > 10_000
            || next_day_capacity_min.is_some_and(|value| !(0..=1440).contains(&value))
        {
            return Err("Revisão do dia inválida.".into());
        }
        let review = DayReview {
            day: day.into(),
            impact,
            energy,
            reflection: reflection.into(),
            next_day_capacity_min,
            finished_at: now_ms()?,
        };
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection.execute("INSERT INTO day_reviews (day, impact, energy, reflection, next_day_capacity_min, finished_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
          ON CONFLICT(day) DO UPDATE SET impact = excluded.impact, energy = excluded.energy, reflection = excluded.reflection, next_day_capacity_min = excluded.next_day_capacity_min, finished_at = excluded.finished_at",
          params![review.day, review.impact, review.energy, review.reflection, review.next_day_capacity_min, review.finished_at]).map_err(|error| error.to_string())?;
        Ok(review)
    }

    pub fn set_next_day_capacity(&self, day: &str, capacity_min: i64) -> Result<DayReview, String> {
        valid_day(day)?;
        if !(0..=1440).contains(&capacity_min) {
            return Err("Disponibilidade inválida.".into());
        }
        let review = match self.get_day_review(day)? {
            Some(mut existing) => {
                existing.next_day_capacity_min = Some(capacity_min);
                existing
            }
            None => DayReview {
                day: day.into(),
                impact: None,
                energy: None,
                reflection: String::new(),
                next_day_capacity_min: Some(capacity_min),
                finished_at: now_ms()?,
            },
        };
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection
            .execute(
                "INSERT INTO day_reviews (day, impact, energy, reflection, next_day_capacity_min, finished_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(day) DO UPDATE SET next_day_capacity_min = excluded.next_day_capacity_min",
                params![
                    review.day,
                    review.impact,
                    review.energy,
                    review.reflection,
                    review.next_day_capacity_min,
                    review.finished_at
                ],
            )
            .map_err(|error| error.to_string())?;
        Ok(review)
    }

    pub fn finish_day(
        &self,
        day: &str,
        start_ms: i64,
        end_ms: i64,
        impact: Option<u8>,
        energy: Option<u8>,
        reflection: &str,
        next_day_capacity_min: Option<i64>,
        next_task_title: Option<&str>,
    ) -> Result<DayReview, String> {
        valid_day(day)?;
        if start_ms >= end_ms
            || impact.is_some_and(|value| !(1..=5).contains(&value))
            || energy.is_some_and(|value| !(1..=5).contains(&value))
            || reflection.chars().count() > 10_000
            || next_day_capacity_min.is_some_and(|value| !(0..=1440).contains(&value))
        {
            return Err("Revisão do dia inválida.".into());
        }
        let next_title = next_task_title.map(valid_title).transpose()?;
        let review = DayReview {
            day: day.into(),
            impact,
            energy,
            reflection: reflection.into(),
            next_day_capacity_min,
            finished_at: now_ms()?,
        };
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let today_tasks = list_for_today_on(&transaction, day, start_ms, end_ms)?;
        let done_ids: HashSet<String> = today_tasks
            .iter()
            .filter(|task| task.is_done)
            .map(|task| task.id.clone())
            .collect();
        for id in &done_ids {
            let is_parent: bool = transaction
                .query_row(
                    "SELECT parent_id IS NULL FROM tasks WHERE id = ?1",
                    [id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if is_parent {
                transaction.execute("UPDATE tasks SET archived_day = ?1 WHERE parent_id = ?2 AND archived_day IS NULL AND deleted_at IS NULL", params![day, id]).map_err(|error| error.to_string())?;
            }
        }
        let mut archive_ids = done_ids.clone();
        for task in &today_tasks {
            if task
                .parent_id
                .as_ref()
                .is_some_and(|id| done_ids.contains(id))
            {
                archive_ids.insert(task.id.clone());
            }
        }
        for id in archive_ids {
            transaction.execute("UPDATE tasks SET archived_day = ?1 WHERE id = ?2 AND archived_day IS NULL AND deleted_at IS NULL", params![day, id]).map_err(|error| error.to_string())?;
        }
        if let Some(title) = next_title {
            let next_day = (crate::repeat::parse_day(day)? + chrono::Duration::days(1))
                .format("%Y-%m-%d")
                .to_string();
            let id = Uuid::now_v7().to_string();
            let order: i64 = transaction
                .query_row(
                    "SELECT COALESCE(MAX(order_key), 0) + 1 FROM tasks",
                    [],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            transaction.execute("INSERT INTO tasks (id, title, created, is_done, order_key, project_id, due_day) VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6)", params![id, title, now_ms()?, order, INBOX_PROJECT_ID, next_day]).map_err(|error| error.to_string())?;
        }
        transaction.execute("INSERT INTO day_reviews (day, impact, energy, reflection, next_day_capacity_min, finished_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
          ON CONFLICT(day) DO UPDATE SET impact = excluded.impact, energy = excluded.energy, reflection = excluded.reflection, next_day_capacity_min = excluded.next_day_capacity_min, finished_at = excluded.finished_at",
          params![review.day, review.impact, review.energy, review.reflection, review.next_day_capacity_min, review.finished_at]).map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(review)
    }

    pub fn list_archived_tasks(&self, day: &str) -> Result<Vec<ArchivedTask>, String> {
        valid_day(day)?;
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection.prepare("SELECT id, title, created, is_done, done_on, project_id, parent_id, is_backlog, due_day, due_with_time, notes, time_spent, time_estimate FROM tasks WHERE archived_day = ?1 AND deleted_at IS NULL ORDER BY (parent_id IS NOT NULL), order_key DESC").map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([day], task_from_row)
            .map_err(|error| error.to_string())?;
        let mut tasks: Vec<Task> = rows
            .collect::<rusqlite::Result<_>>()
            .map_err(|error| error.to_string())?;
        attach_tags(&connection, &mut tasks).map_err(|error| error.to_string())?;
        Ok(tasks
            .into_iter()
            .map(|task| ArchivedTask {
                task,
                archived_day: day.into(),
            })
            .collect())
    }

    pub fn list_archived_tasks_for_project(
        &self,
        project_id: &str,
    ) -> Result<Vec<ArchivedTask>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
                [project_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Projeto não encontrado.".to_owned());
        }
        let mut statement = connection
            .prepare(
                "SELECT id, title, created, is_done, done_on, project_id, parent_id, is_backlog,
                        due_day, due_with_time, notes, time_spent, time_estimate, archived_day
                 FROM tasks
                 WHERE project_id = ?1 AND archived_day IS NOT NULL AND deleted_at IS NULL
                 ORDER BY archived_day DESC, (parent_id IS NOT NULL), order_key DESC",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([project_id], |row| {
                let task = task_from_row(row)?;
                let archived_day: String = row.get(13)?;
                Ok((task, archived_day))
            })
            .map_err(|error| error.to_string())?;
        let entries = rows
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?;
        let mut tasks: Vec<Task> = entries.iter().map(|(task, _)| task.clone()).collect();
        attach_tags(&connection, &mut tasks).map_err(|error| error.to_string())?;
        Ok(tasks
            .into_iter()
            .zip(entries)
            .map(|(task, (_, archived_day))| ArchivedTask { task, archived_day })
            .collect())
    }

    pub fn restore_archived_task(&self, id: &str) -> Result<Task, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let (parent_id, day): (Option<String>, String) = transaction.query_row("SELECT parent_id, archived_day FROM tasks WHERE id = ?1 AND archived_day IS NOT NULL AND deleted_at IS NULL", [id], |row| Ok((row.get(0)?, row.get(1)?))).optional().map_err(|error| error.to_string())?.ok_or("Tarefa arquivada não encontrada.")?;
        if let Some(parent_id) = parent_id {
            let parent_archived: bool = transaction
                .query_row(
                    "SELECT archived_day IS NOT NULL FROM tasks WHERE id = ?1",
                    [parent_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if parent_archived {
                return Err("Restaura primeiro a tarefa principal.".into());
            }
        }
        transaction.execute("UPDATE tasks SET archived_day = NULL WHERE (id = ?1 OR parent_id = ?1) AND archived_day = ?2", params![id, day]).map_err(|error| error.to_string())?;
        let task = read_task(&transaction, id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(task)
    }
}

pub(super) fn read_habits(connection: &Connection) -> Result<Vec<Habit>, String> {
    let mut statement = connection
        .prepare(
            "SELECT id, title, icon, goal, enabled, weekdays_json FROM habits ORDER BY rowid ASC",
        )
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, bool>(4)?,
                row.get::<_, String>(5)?,
            ))
        })
        .map_err(|error| error.to_string())?;
    rows.map(|row| {
        let (id, title, icon, goal, enabled, weekdays_json) =
            row.map_err(|error| error.to_string())?;
        let weekdays = serde_json::from_str(&weekdays_json)
            .map_err(|error| format!("Hábito {id}: {error}"))?;
        Ok(Habit {
            id,
            title,
            icon,
            goal,
            enabled,
            weekdays,
        })
    })
    .collect()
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
    fn deleting_habit_removes_its_entries_and_keeps_other_habits() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let removed = store
            .save_habit(None, "Caminhar", "directions_walk", 1, true, vec![1])
            .unwrap();
        let kept = store
            .save_habit(None, "Ler", "menu_book", 1, true, vec![1])
            .unwrap();
        store.set_habit_day(&removed.id, "2026-12-14", 1).unwrap();
        store.set_habit_day(&kept.id, "2026-12-14", 1).unwrap();
        assert!(store.delete_habit(&removed.id).unwrap());
        assert!(store.delete_habit(&removed.id).is_err());
        assert_eq!(store.list_habits().unwrap()[0].id, kept.id);
        let entries = store
            .list_habit_entries("2026-12-14", "2026-12-14")
            .unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].habit_id, kept.id);
        let backup = read_backup_document(&store.connect().unwrap()).unwrap();
        assert_eq!(backup.habits.len(), 1);
        assert_eq!(backup.habit_entries.len(), 1);
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn planner_capacity_updates_without_overwriting_day_review() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let review = store
            .save_day_review("2026-12-18", Some(4), Some(3), "Bom dia", Some(480))
            .unwrap();
        let updated = store.set_next_day_capacity("2026-12-18", 360).unwrap();
        assert_eq!(updated.next_day_capacity_min, Some(360));
        assert_eq!(updated.impact, Some(4));
        assert_eq!(updated.energy, Some(3));
        assert_eq!(updated.reflection, "Bom dia");
        assert_eq!(updated.finished_at, review.finished_at);
        let fresh = store.set_next_day_capacity("2026-12-19", 300).unwrap();
        assert_eq!(fresh.next_day_capacity_min, Some(300));
        assert_eq!(fresh.impact, None);
        assert_eq!(fresh.reflection, "");
        assert!(store.set_next_day_capacity("2026-12-18", -1).is_err());
        assert!(store.set_next_day_capacity("2026-12-18", 1441).is_err());
        assert_eq!(
            store
                .get_day_review("2026-12-18")
                .unwrap()
                .unwrap()
                .next_day_capacity_min,
            Some(360)
        );
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn archived_tasks_can_be_listed_per_project() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let first = store.create_project("Casa").unwrap();
        let second = store.create_project("Trabalho").unwrap();
        let done = store
            .create_in_project("Arquivada casa", &first.id)
            .unwrap();
        let open = store.create_in_project("Aberta casa", &first.id).unwrap();
        let other = store
            .create_in_project("Arquivada trabalho", &second.id)
            .unwrap();
        store.set_done(&done.id, true).unwrap();
        store.set_done(&other.id, true).unwrap();
        store
            .archive_completed_tasks(&[done.id.clone(), other.id.clone()], "2026-12-21")
            .unwrap();
        let listed = store.list_archived_tasks_for_project(&first.id).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].task.id, done.id);
        assert_eq!(listed[0].archived_day, "2026-12-21");
        assert!(listed[0].task.tags.is_empty());
        assert!(store.list_archived_tasks_for_project("missing").is_err());
        store.restore_archived_task(&done.id).unwrap();
        assert!(store
            .list_archived_tasks_for_project(&first.id)
            .unwrap()
            .is_empty());
        assert!(store
            .list_for_project(&first.id)
            .unwrap()
            .iter()
            .any(|task| task.id == done.id));
        assert!(store
            .list_for_project(&first.id)
            .unwrap()
            .iter()
            .any(|task| task.id == open.id));
        assert_eq!(
            store
                .list_archived_tasks_for_project(&second.id)
                .unwrap()
                .len(),
            1
        );
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn finishing_day_archives_done_families_atomically_and_restores_them() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Trabalho").unwrap();
        let done = store.create_in_project("Feita", &project.id).unwrap();
        let child = store.create_subtask(&done.id, "Filha aberta").unwrap();
        let open = store.create_in_project("Por fazer", &project.id).unwrap();
        store.set_due_day(&done.id, Some("2026-12-18")).unwrap();
        store.set_due_day(&open.id, Some("2026-12-18")).unwrap();
        store.set_done(&done.id, true).unwrap();
        assert!(store
            .finish_day("2026-12-18", 0, 1, None, None, "", Some(480), Some("  "))
            .is_err());
        assert!(store.list_archived_tasks("2026-12-18").unwrap().is_empty());
        assert!(store.get_day_review("2026-12-18").unwrap().is_none());
        let review = store
            .finish_day(
                "2026-12-18",
                0,
                1,
                Some(4),
                Some(3),
                "Terminado",
                Some(420),
                Some("Amanhã"),
            )
            .unwrap();
        assert_eq!(review.reflection, "Terminado");
        let archived = store.list_archived_tasks("2026-12-18").unwrap();
        assert_eq!(archived.len(), 2);
        assert!(archived.iter().any(|entry| entry.task.id == done.id));
        assert!(archived.iter().any(|entry| entry.task.id == child.id));
        let active = store.list_for_project(&project.id).unwrap();
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].id, open.id);
        assert!(store
            .search_tasks("Feita", true)
            .unwrap()
            .results
            .is_empty());
        assert!(store
            .list_for_today("2026-12-18", 0, 1)
            .unwrap()
            .iter()
            .all(|task| task.id != done.id));
        let tomorrow = store.list_for_today("2026-12-19", 0, 1).unwrap();
        assert!(tomorrow.iter().any(|task| task.title == "Amanhã"));
        let backup = read_backup_document(&store.connect().unwrap()).unwrap();
        validate_backup(&backup).unwrap();
        assert_eq!(
            backup
                .tasks
                .iter()
                .find(|task| task.id == done.id)
                .unwrap()
                .archived_day
                .as_deref(),
            Some("2026-12-18")
        );
        let mut connection = store.connect().unwrap();
        let transaction = connection.transaction().unwrap();
        write_backup_document(&transaction, &backup).unwrap();
        transaction.commit().unwrap();
        assert_eq!(store.list_archived_tasks("2026-12-18").unwrap().len(), 2);
        store.restore_archived_task(&done.id).unwrap();
        assert!(store.list_archived_tasks("2026-12-18").unwrap().is_empty());
        assert_eq!(store.list_for_project(&project.id).unwrap().len(), 3);
        drop(store);
        cleanup(&path);
    }
}
