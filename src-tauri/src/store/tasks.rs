use super::projects::read_project;
use super::tags::{attach_tags, copy_task_tags};
use super::TaskStore;
use crate::db::now_ms;
use crate::models::*;
use crate::repeat::validate as validate_repeat_rule;
use crate::repeat::{next_day as next_repeat_day, RepeatRule};
use crate::validation::*;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

impl TaskStore {
    #[cfg(test)]
    pub fn list(&self) -> rusqlite::Result<Vec<Task>> {
        let connection = self.connect()?;
        let mut statement = connection.prepare(
            "SELECT id, title, created, is_done, done_on, project_id, parent_id, is_backlog, due_day, due_with_time, notes, time_spent, time_estimate FROM tasks
             WHERE deleted_at IS NULL AND archived_day IS NULL ORDER BY order_key DESC",
        )?;
        let rows = statement.query_map([], task_from_row)?;
        let mut tasks: Vec<Task> = rows.collect::<rusqlite::Result<_>>()?;
        attach_tags(&connection, &mut tasks)?;
        Ok(tasks)
    }

    pub fn list_for_project(&self, project_id: &str) -> rusqlite::Result<Vec<Task>> {
        let connection = self.connect()?;
        let mut statement = connection.prepare(
            "SELECT id, title, created, is_done, done_on, project_id, parent_id, is_backlog, due_day, due_with_time, notes, time_spent, time_estimate FROM tasks
             WHERE project_id = ?1 AND deleted_at IS NULL AND archived_day IS NULL
             ORDER BY (parent_id IS NOT NULL) ASC,
               is_backlog ASC,
               CASE WHEN parent_id IS NULL THEN order_key END DESC,
               CASE WHEN parent_id IS NOT NULL THEN order_key END ASC",
        )?;
        let rows = statement.query_map([project_id], task_from_row)?;
        let mut tasks: Vec<Task> = rows.collect::<rusqlite::Result<_>>()?;
        attach_tags(&connection, &mut tasks)?;
        Ok(tasks)
    }

    pub fn list_for_tag(&self, tag_id: &str) -> Result<Vec<Task>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let known: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
                [tag_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !known {
            return Err("Etiqueta não encontrada.".to_owned());
        }
        let mut statement = connection
            .prepare(
                "SELECT task.id, task.title, task.created, task.is_done, task.done_on,
                    task.project_id, task.parent_id, task.is_backlog, task.due_day,
                    task.due_with_time, task.notes, task.time_spent, task.time_estimate
                 FROM tasks task
                 JOIN task_tags link ON link.task_id = task.id
                 JOIN projects project ON project.id = task.project_id
                 WHERE link.tag_id = ?1 AND task.deleted_at IS NULL AND task.archived_day IS NULL AND project.is_archived = 0
                 ORDER BY project.order_key ASC,
                   (task.parent_id IS NOT NULL) ASC,
                   task.is_backlog ASC,
                   CASE WHEN task.parent_id IS NULL THEN task.order_key END DESC,
                   CASE WHEN task.parent_id IS NOT NULL THEN task.order_key END ASC",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([tag_id], task_from_row)
            .map_err(|error| error.to_string())?;
        let mut tasks: Vec<Task> = rows
            .collect::<rusqlite::Result<_>>()
            .map_err(|error| error.to_string())?;
        attach_tags(&connection, &mut tasks).map_err(|error| error.to_string())?;
        Ok(tasks)
    }

    pub fn list_for_today(
        &self,
        day: &str,
        start_ms: i64,
        end_ms: i64,
    ) -> Result<Vec<Task>, String> {
        valid_day(day)?;
        if start_ms >= end_ms {
            return Err("Intervalo do dia inválido.".to_owned());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        list_for_today_on(&connection, day, start_ms, end_ms)
    }

    pub fn move_today_task(
        &self,
        id: &str,
        direction: &str,
        day: &str,
        start_ms: i64,
        end_ms: i64,
    ) -> Result<bool, String> {
        valid_day(day)?;
        if start_ms >= end_ms {
            return Err("Intervalo do dia inválido.".to_owned());
        }
        if !matches!(direction, "up" | "down" | "top" | "bottom") {
            return Err("Direção inválida.".to_owned());
        }
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let visible = list_for_today_on(&transaction, day, start_ms, end_ms)?;
        let visible_ids: HashSet<&str> = visible.iter().map(|task| task.id.as_str()).collect();
        let movable: Vec<&str> = visible
            .iter()
            .filter(|task| {
                !task.is_done
                    && task
                        .parent_id
                        .as_deref()
                        .is_none_or(|parent| !visible_ids.contains(parent))
            })
            .map(|task| task.id.as_str())
            .collect();
        let Some(current_index) = movable.iter().position(|task_id| *task_id == id) else {
            return if visible_ids.contains(id) {
                Ok(false)
            } else {
                Err("Tarefa não presente em Hoje.".to_owned())
            };
        };
        let target_index = match direction {
            "up" => current_index.saturating_sub(1),
            "down" => (current_index + 1).min(movable.len() - 1),
            "top" => 0,
            "bottom" => movable.len() - 1,
            _ => unreachable!(),
        };
        if target_index == current_index {
            return Ok(false);
        }

        let mut order = read_today_order(&transaction, day)?;
        let mut known: HashSet<String> = order.iter().cloned().collect();
        for task_id in &movable {
            if known.insert((*task_id).to_owned()) {
                order.push((*task_id).to_owned());
            }
        }
        order.retain(|task_id| task_id != id);
        let insert_at = match direction {
            "top" => 0,
            "bottom" => order.len(),
            "up" => order
                .iter()
                .position(|task_id| task_id == movable[target_index])
                .ok_or_else(|| "Tarefa vizinha não encontrada.".to_owned())?,
            "down" => {
                order
                    .iter()
                    .position(|task_id| task_id == movable[target_index])
                    .ok_or_else(|| "Tarefa vizinha não encontrada.".to_owned())?
                    + 1
            }
            _ => unreachable!(),
        };
        order.insert(insert_at, id.to_owned());
        let serialized = serde_json::to_string(&TodayOrder {
            day: day.to_owned(),
            ids: order,
        })
        .map_err(|error| error.to_string())?;
        transaction
            .execute(
                "INSERT INTO app_state (key, value) VALUES ('today_order', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [serialized],
            )
            .map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(true)
    }

    pub fn set_time_estimate(&self, id: &str, time_estimate: Option<i64>) -> Result<Task, String> {
        if let Some(value) = time_estimate {
            if value < 0 {
                return Err("A estimativa não pode ser negativa.".to_owned());
            }
            if value > 3_596_400_000 {
                return Err("A estimativa é demasiado grande.".to_owned());
            }
        }
        let time_estimate = time_estimate.filter(|value| *value > 0);
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE tasks SET time_estimate = ?2 WHERE id = ?1 AND deleted_at IS NULL",
                params![id, time_estimate],
            )
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Tarefa não encontrada.".to_owned());
        }
        read_task(&connection, id)
    }

    pub fn set_task_notes(&self, id: &str, notes: &str) -> Result<Task, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE tasks SET notes = ?2 WHERE id = ?1 AND deleted_at IS NULL",
                params![id, notes],
            )
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Tarefa não encontrada.".to_owned());
        }
        read_task(&connection, id)
    }

    pub fn task_deadline(&self, task_id: &str) -> Result<Option<String>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection
            .query_row(
                "SELECT day FROM task_deadlines WHERE task_id = ?1",
                [task_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())
    }

    pub fn set_task_deadline(
        &self,
        task_id: &str,
        day: Option<&str>,
    ) -> Result<Option<String>, String> {
        if let Some(value) = day {
            valid_day(value)?;
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND deleted_at IS NULL)",
                [task_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Tarefa não encontrada.".into());
        }
        if let Some(value) = day {
            connection.execute("INSERT INTO task_deadlines (task_id, day) VALUES (?1, ?2) ON CONFLICT(task_id) DO UPDATE SET day = excluded.day", params![task_id, value]).map_err(|error| error.to_string())?;
        } else {
            connection
                .execute("DELETE FROM task_deadlines WHERE task_id = ?1", [task_id])
                .map_err(|error| error.to_string())?;
        }
        Ok(day.map(str::to_owned))
    }

    pub fn archive_completed_tasks(&self, ids: &[String], day: &str) -> Result<usize, String> {
        valid_day(day)?;
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let mut archived = 0;
        let mut seen = HashSet::new();
        for id in ids {
            if !seen.insert(id) {
                continue;
            }
            let valid: bool = transaction.query_row("SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND parent_id IS NULL AND is_done = 1 AND deleted_at IS NULL AND archived_day IS NULL)", [id], |row| row.get(0)).map_err(|error| error.to_string())?;
            if !valid {
                return Err("A seleção contém uma tarefa indisponível para arquivo.".into());
            }
            archived += transaction.execute("UPDATE tasks SET archived_day = ?2 WHERE (id = ?1 OR parent_id = ?1) AND deleted_at IS NULL AND archived_day IS NULL", params![id, day]).map_err(|error| error.to_string())?;
        }
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(archived)
    }

    pub fn list_task_attachments(&self, task_id: &str) -> Result<Vec<TaskAttachmentInfo>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection.prepare("SELECT id, name, mime_type, length(bytes), created FROM task_attachments WHERE task_id = ?1 ORDER BY created, id").map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([task_id], |row| {
                Ok(TaskAttachmentInfo {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    mime_type: row.get(2)?,
                    size: row.get::<_, i64>(3)? as usize,
                    created: row.get(4)?,
                })
            })
            .map_err(|error| error.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?;
        Ok(rows)
    }

    pub fn add_task_attachment(
        &self,
        task_id: &str,
        name: &str,
        mime_type: &str,
        bytes: Vec<u8>,
    ) -> Result<TaskAttachmentInfo, String> {
        let name = name.trim();
        if name.is_empty()
            || name.len() > 255
            || name.contains('/')
            || name.contains('\\')
            || bytes.is_empty()
            || bytes.len() > 5_000_000
        {
            return Err("Anexo inválido. Escolhe um ficheiro até 5 MB.".into());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND deleted_at IS NULL)",
                [task_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Tarefa não encontrada.".into());
        }
        let info = TaskAttachmentInfo {
            id: Uuid::now_v7().to_string(),
            name: name.into(),
            mime_type: mime_type.chars().take(100).collect(),
            size: bytes.len(),
            created: now_ms()?,
        };
        connection.execute("INSERT INTO task_attachments (id, task_id, name, mime_type, bytes, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)", params![info.id, task_id, info.name, info.mime_type, bytes, info.created]).map_err(|error| error.to_string())?;
        Ok(info)
    }

    pub fn read_task_attachment(&self, task_id: &str, id: &str) -> Result<TaskAttachment, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection.query_row("SELECT id, task_id, name, mime_type, bytes, created FROM task_attachments WHERE id = ?1 AND task_id = ?2", params![id, task_id], |row| Ok(TaskAttachment { id: row.get(0)?, task_id: row.get(1)?, name: row.get(2)?, mime_type: row.get(3)?, bytes: row.get(4)?, created: row.get(5)? }))
            .map_err(|error| error.to_string())
    }

    pub fn delete_task_attachment(&self, task_id: &str, id: &str) -> Result<bool, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection
            .execute(
                "DELETE FROM task_attachments WHERE id = ?1 AND task_id = ?2",
                params![id, task_id],
            )
            .map(|count| count > 0)
            .map_err(|error| error.to_string())
    }

    pub fn set_task_backlog(&self, id: &str, is_backlog: bool) -> Result<Task, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let current: Option<(String, Option<String>, bool)> = transaction
            .query_row(
                "SELECT project_id, parent_id, is_backlog FROM tasks
                 WHERE id = ?1 AND deleted_at IS NULL",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        let (project_id, parent_id, current_backlog) =
            current.ok_or_else(|| "Tarefa não encontrada.".to_owned())?;
        if parent_id.is_some() {
            return Err("Move a tarefa principal para alterar a lista.".to_owned());
        }
        if current_backlog == is_backlog {
            return read_task(&transaction, id);
        }
        if is_backlog {
            let project = read_project(&transaction, &project_id)?;
            if !project.is_enable_backlog {
                return Err("O backlog deste projeto está desativado.".to_owned());
            }
        }
        let next_order: i64 = if is_backlog {
            transaction
                .query_row(
                    "SELECT COALESCE(MAX(order_key), 0) + 1 FROM tasks
                     WHERE project_id = ?1 AND parent_id IS NULL AND is_backlog = 1",
                    [&project_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?
        } else {
            transaction
                .query_row(
                    "SELECT COALESCE(MIN(order_key), 0) - 1 FROM tasks
                     WHERE project_id = ?1 AND parent_id IS NULL AND is_backlog = 0",
                    [&project_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?
        };
        transaction
            .execute(
                "UPDATE tasks SET is_backlog = ?1, order_key = ?2 WHERE id = ?3",
                params![is_backlog, next_order, id],
            )
            .map_err(|error| error.to_string())?;
        let task = read_task(&transaction, id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(task)
    }

    #[cfg(test)]
    pub fn create(&self, title: &str) -> Result<Task, String> {
        self.create_in_project(title, INBOX_PROJECT_ID)
    }

    pub fn create_in_project(&self, title: &str, project_id: &str) -> Result<Task, String> {
        self.insert_task(title, Some(project_id), None, None)
    }

    pub fn create_for_today(&self, title: &str, day: &str) -> Result<Task, String> {
        self.insert_task(title, Some(INBOX_PROJECT_ID), None, Some(day))
    }

    pub fn create_subtask(&self, parent_id: &str, title: &str) -> Result<Task, String> {
        self.insert_task(title, None, Some(parent_id), None)
    }

    pub fn create_subtask_for_today(
        &self,
        parent_id: &str,
        title: &str,
        day: &str,
    ) -> Result<Task, String> {
        self.insert_task(title, None, Some(parent_id), Some(day))
    }

    pub fn duplicate_task(&self, id: &str) -> Result<Task, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let source: Option<(
            String,
            String,
            Option<String>,
            bool,
            Option<String>,
            Option<i64>,
            String,
            Option<i64>,
        )> = transaction
            .query_row(
                "SELECT title, project_id, parent_id, is_done, due_day, due_with_time, notes, time_estimate FROM tasks
                 WHERE id = ?1 AND deleted_at IS NULL",
                [id],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                        row.get(6)?,
                        row.get(7)?,
                    ))
                },
            )
            .optional()
            .map_err(|error| error.to_string())?;
        let (
            source_title,
            project_id,
            parent_id,
            is_done,
            due_day,
            due_with_time,
            notes,
            time_estimate,
        ) = source.ok_or_else(|| "Tarefa não encontrada.".to_owned())?;
        if parent_id.is_some() || is_done {
            return Err("Só é possível duplicar uma tarefa principal por concluir.".to_owned());
        }
        let children: Vec<(
            String,
            String,
            bool,
            Option<i64>,
            Option<String>,
            Option<i64>,
            String,
            Option<i64>,
        )> = {
            let mut statement = transaction
                .prepare(
                    "SELECT id, title, is_done, done_on, due_day, due_with_time, notes, time_estimate FROM tasks
                     WHERE parent_id = ?1 AND deleted_at IS NULL ORDER BY order_key ASC",
                )
                .map_err(|error| error.to_string())?;
            let result = statement
                .query_map([id], |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                        row.get(6)?,
                        row.get(7)?,
                    ))
                })
                .map_err(|error| error.to_string())?
                .collect::<rusqlite::Result<_>>()
                .map_err(|error| error.to_string())?;
            result
        };
        let created = now_ms()?;
        let mut next_order: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(order_key), 0) + 1 FROM tasks",
                [],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        let duplicate = Task {
            id: Uuid::now_v7().to_string(),
            title: format!("{source_title} (copy)"),
            created,
            is_done: false,
            done_on: None,
            project_id,
            parent_id: None,
            is_backlog: false,
            due_day,
            due_with_time,
            notes,
            time_spent: 0,
            time_estimate,
            tags: Vec::new(),
        };
        transaction
            .execute(
                "INSERT INTO tasks (id, title, created, is_done, order_key, project_id, parent_id, due_day, due_with_time, notes, time_estimate)
                 VALUES (?1, ?2, ?3, 0, ?4, ?5, NULL, ?6, ?7, ?8, ?9)",
                params![
                    duplicate.id,
                    duplicate.title,
                    created,
                    next_order,
                    duplicate.project_id,
                    duplicate.due_day,
                    duplicate.due_with_time,
                    duplicate.notes,
                    duplicate.time_estimate
                ],
            )
            .map_err(|error| error.to_string())?;
        copy_task_tags(&transaction, id, &duplicate.id).map_err(|error| error.to_string())?;
        for (
            child_id,
            title,
            child_done,
            child_done_on,
            child_due_day,
            child_due_with_time,
            child_notes,
            child_time_estimate,
        ) in children
        {
            next_order += 1;
            let new_child_id = Uuid::now_v7().to_string();
            transaction
                .execute(
                    "INSERT INTO tasks (id, title, created, is_done, done_on, order_key, project_id, parent_id, due_day, due_with_time, notes, time_estimate)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                    params![new_child_id, title, created, child_done,
                            child_done_on, next_order, duplicate.project_id, duplicate.id, child_due_day, child_due_with_time, child_notes, child_time_estimate],
                )
                .map_err(|error| error.to_string())?;
            copy_task_tags(&transaction, &child_id, &new_child_id)
                .map_err(|error| error.to_string())?;
        }
        let duplicate = read_task(&transaction, &duplicate.id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(duplicate)
    }

    fn insert_task(
        &self,
        title: &str,
        project_id: Option<&str>,
        parent_id: Option<&str>,
        due_day: Option<&str>,
    ) -> Result<Task, String> {
        let title = valid_title(title)?;
        if let Some(day) = due_day {
            valid_day(day)?;
        }
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let project_id = if let Some(parent_id) = parent_id {
            let parent: Option<(String, Option<String>, Option<i64>, bool)> = transaction
                .query_row(
                    "SELECT project_id, parent_id, deleted_at, is_done FROM tasks WHERE id = ?1",
                    [parent_id],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
                )
                .optional()
                .map_err(|error| error.to_string())?;
            match parent {
                Some((project_id, None, None, false)) => project_id,
                _ => return Err("Tarefa principal não encontrada.".to_owned()),
            }
        } else {
            let project_id = project_id.unwrap_or(INBOX_PROJECT_ID);
            if project_id.is_empty() {
                INBOX_PROJECT_ID.to_owned()
            } else {
                project_id.to_owned()
            }
        };
        let task = Task {
            id: Uuid::now_v7().to_string(),
            title,
            created: now_ms()?,
            is_done: false,
            done_on: None,
            project_id,
            parent_id: parent_id.map(str::to_owned),
            is_backlog: false,
            due_day: due_day.map(str::to_owned),
            due_with_time: None,
            notes: String::new(),
            time_spent: 0,
            time_estimate: None,
            tags: Vec::new(),
        };
        let next_order: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(order_key), 0) + 1 FROM tasks",
                [],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        transaction
            .execute(
                "INSERT INTO tasks (id, title, created, is_done, order_key, project_id, parent_id, due_day)
                 VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7)",
                params![
                    task.id,
                    task.title,
                    task.created,
                    next_order,
                    task.project_id,
                    task.parent_id,
                    task.due_day
                ],
            )
            .map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(task)
    }

    pub fn update_title(&self, id: &str, title: &str) -> Result<Task, String> {
        let title = valid_title(title)?;
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE tasks SET title = ?1 WHERE id = ?2 AND deleted_at IS NULL",
                params![title, id],
            )
            .map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        read_task(&connection, id)
    }

    pub fn set_due_day(&self, id: &str, due_day: Option<&str>) -> Result<Task, String> {
        if let Some(day) = due_day {
            valid_day(day)?;
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE tasks SET due_day = ?1, due_with_time = NULL WHERE id = ?2 AND deleted_at IS NULL",
                params![due_day, id],
            )
            .map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        read_task(&connection, id)
    }

    pub fn set_due_with_time(&self, id: &str, due_with_time: Option<i64>) -> Result<Task, String> {
        if let Some(timestamp) = due_with_time {
            if timestamp <= 0 || timestamp > 8_640_000_000_000_000 {
                return Err("Hora agendada inválida.".to_owned());
            }
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE tasks SET due_with_time = ?1, due_day = NULL WHERE id = ?2 AND deleted_at IS NULL",
                params![due_with_time, id],
            )
            .map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        read_task(&connection, id)
    }

    pub fn schedule_for_today(
        &self,
        id: &str,
        day: &str,
        start_ms: i64,
        end_ms: i64,
    ) -> Result<Task, String> {
        valid_day(day)?;
        if start_ms >= end_ms {
            return Err("Intervalo do dia inválido.".to_owned());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE tasks SET due_day = ?1,
                   due_with_time = CASE
                     WHEN due_with_time >= ?2 AND due_with_time < ?3 THEN due_with_time
                     ELSE NULL END
                 WHERE id = ?4 AND deleted_at IS NULL",
                params![day, start_ms, end_ms, id],
            )
            .map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        read_task(&connection, id)
    }

    #[cfg(test)]
    pub fn set_done(&self, id: &str, is_done: bool) -> Result<Task, String> {
        let day = chrono::Local::now().format("%Y-%m-%d").to_string();
        self.set_done_on_day(id, is_done, &day)
    }

    pub fn set_done_on_day(
        &self,
        id: &str,
        is_done: bool,
        completion_day: &str,
    ) -> Result<Task, String> {
        valid_day(completion_day)?;
        let done_on = if is_done { Some(now_ms()?) } else { None };
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let was_done: bool = transaction.query_row("SELECT is_done FROM tasks WHERE id = ?1 AND deleted_at IS NULL AND archived_day IS NULL", [id], |row| row.get(0)).optional().map_err(|error| error.to_string())?.ok_or("Tarefa não encontrada.")?;
        let changed = transaction
            .execute(
                "UPDATE tasks SET is_done = ?1, done_on = ?2
                 WHERE id = ?3 AND deleted_at IS NULL AND archived_day IS NULL",
                params![is_done, done_on, id],
            )
            .map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        if is_done && !was_done {
            create_next_repeat_task(&transaction, id, completion_day)?;
        }
        let task = read_task(&transaction, id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(task)
    }

    pub fn get_repeat_rule(&self, task_id: &str) -> Result<Option<RepeatRule>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        read_repeat_rule(&connection, task_id)
    }

    #[cfg(test)]
    pub fn save_repeat_rule(
        &self,
        task_id: &str,
        anchor_day: &str,
        cycle: &str,
        every: u32,
        weekdays: Vec<u32>,
        until_day: Option<&str>,
        paused: bool,
    ) -> Result<RepeatRule, String> {
        let day = chrono::Local::now().format("%Y-%m-%d").to_string();
        self.save_repeat_rule_on_day(
            task_id, anchor_day, cycle, every, weekdays, until_day, paused, &day,
        )
    }

    pub fn save_repeat_rule_on_day(
        &self,
        task_id: &str,
        anchor_day: &str,
        cycle: &str,
        every: u32,
        weekdays: Vec<u32>,
        until_day: Option<&str>,
        paused: bool,
        completion_day: &str,
    ) -> Result<RepeatRule, String> {
        valid_day(completion_day)?;
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let task = read_task(&transaction, task_id)?;
        if task.parent_id.is_some() {
            return Err("A repetição exige uma tarefa principal.".into());
        }
        let live: bool = transaction
            .query_row(
                "SELECT deleted_at IS NULL AND archived_day IS NULL FROM tasks WHERE id = ?1",
                [task_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !live {
            return Err("Tarefa eliminada.".into());
        }
        let id = read_repeat_rule(&transaction, task_id)?
            .map(|rule| rule.id)
            .unwrap_or_else(|| Uuid::now_v7().to_string());
        let rule = RepeatRule {
            id,
            task_id: task_id.to_owned(),
            anchor_day: anchor_day.to_owned(),
            cycle: cycle.to_owned(),
            every,
            weekdays,
            until_day: until_day.map(str::to_owned),
            paused,
        };
        validate_repeat_rule(&rule)?;
        transaction
            .execute(
                "UPDATE tasks SET due_day = ?1, due_with_time = NULL WHERE id = ?2",
                params![anchor_day, task_id],
            )
            .map_err(|error| error.to_string())?;
        let payload = serde_json::to_string(&rule).map_err(|error| error.to_string())?;
        transaction.execute("INSERT INTO repeat_rules (id, task_id, payload) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET task_id = excluded.task_id, payload = excluded.payload", params![rule.id, task_id, payload]).map_err(|error| error.to_string())?;
        if task.is_done && !paused {
            create_next_repeat_task(&transaction, task_id, completion_day)?;
        }
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(rule)
    }

    pub fn delete_repeat_rule(&self, task_id: &str) -> Result<bool, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        Ok(connection
            .execute("DELETE FROM repeat_rules WHERE task_id = ?1", [task_id])
            .map_err(|error| error.to_string())?
            > 0)
    }

    pub fn move_task_to_project(&self, id: &str, target_project_id: &str) -> Result<Task, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let source: Option<(String, Option<String>)> = transaction
            .query_row(
                "SELECT project_id, parent_id FROM tasks WHERE id = ?1 AND deleted_at IS NULL",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        let (source_project_id, parent_id) =
            source.ok_or_else(|| "Tarefa não encontrada.".to_owned())?;
        if parent_id.is_some() {
            return Err("Move a tarefa principal para mudar o projeto das subtarefas.".to_owned());
        }
        if source_project_id == target_project_id {
            return read_task(&transaction, id);
        }
        let target_exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
                [target_project_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !target_exists {
            return Err("Projeto de destino não encontrado.".to_owned());
        }
        let next_order: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(order_key), 0) + 1 FROM tasks",
                [],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        transaction
            .execute(
                "UPDATE tasks SET project_id = ?1, is_backlog = 0,
                   order_key = CASE WHEN id = ?2 THEN ?3 ELSE order_key END
                 WHERE (id = ?2 OR parent_id = ?2) AND project_id = ?4",
                params![target_project_id, id, next_order, source_project_id],
            )
            .map_err(|error| error.to_string())?;
        let task = read_task(&transaction, id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(task)
    }

    pub fn promote_subtask(&self, id: &str) -> Result<Task, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let parent_id: Option<Option<String>> = transaction
            .query_row(
                "SELECT parent_id FROM tasks WHERE id = ?1 AND deleted_at IS NULL",
                [id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        match parent_id {
            Some(Some(_)) => {}
            Some(None) => return Err("A tarefa já é principal.".to_owned()),
            None => return Err("Subtarefa não encontrada.".to_owned()),
        }
        let next_order: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(order_key), 0) + 1 FROM tasks",
                [],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        transaction
            .execute(
                "UPDATE tasks SET parent_id = NULL, is_backlog = 0, order_key = ?1 WHERE id = ?2",
                params![next_order, id],
            )
            .map_err(|error| error.to_string())?;
        let promoted = read_task(&transaction, id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(promoted)
    }

    pub fn nest_task(&self, id: &str, parent_id: &str) -> Result<Task, String> {
        if id == parent_id {
            return Err("Uma tarefa não pode ficar dentro de si própria.".to_owned());
        }
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let read_row =
            |task_id: &str| -> Result<Option<(String, Option<String>, bool, bool, bool)>, String> {
                transaction
                    .query_row(
                        "SELECT project_id, parent_id, is_backlog, is_done,
                        EXISTS(SELECT 1 FROM tasks child WHERE child.parent_id = tasks.id)
                     FROM tasks WHERE id = ?1 AND deleted_at IS NULL",
                        [task_id],
                        |row| {
                            Ok((
                                row.get(0)?,
                                row.get(1)?,
                                row.get(2)?,
                                row.get(3)?,
                                row.get(4)?,
                            ))
                        },
                    )
                    .optional()
                    .map_err(|error| error.to_string())
            };
        let source = read_row(id)?.ok_or_else(|| "Tarefa não encontrada.".to_owned())?;
        let target =
            read_row(parent_id)?.ok_or_else(|| "Tarefa de destino não encontrada.".to_owned())?;
        let (source_project, source_parent, _, source_done, _) = source;
        let (target_project, target_parent, target_backlog, target_done, _) = target;
        if source_parent.is_some() {
            return Err("Só uma tarefa principal pode ser movida para dentro de outra.".to_owned());
        }
        if target_parent.is_some() {
            return Err("Só é permitido um nível de subtarefas.".to_owned());
        }
        if source_done || target_done {
            return Err("Não é possível mover tarefas concluídas para dentro de outra.".to_owned());
        }
        if source_project != target_project {
            return Err("A tarefa e o destino têm de estar no mesmo projeto.".to_owned());
        }
        let next_order: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(order_key), 0) + 1 FROM tasks WHERE parent_id = ?1",
                [parent_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        transaction
            .execute(
                "UPDATE tasks SET parent_id = ?1, is_backlog = ?2, order_key = ?3 WHERE id = ?4",
                params![parent_id, target_backlog, next_order, id],
            )
            .map_err(|error| error.to_string())?;
        transaction
            .execute(
                "UPDATE tasks SET is_backlog = ?1 WHERE parent_id = ?2",
                params![target_backlog, id],
            )
            .map_err(|error| error.to_string())?;
        let nested = read_task(&transaction, id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(nested)
    }

    pub fn move_task(&self, id: &str, direction: &str) -> Result<bool, String> {
        if !matches!(direction, "up" | "down" | "top" | "bottom") {
            return Err("Direção inválida.".to_owned());
        }
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let current: Option<(String, Option<String>, i64, bool, bool)> = transaction
            .query_row(
                "SELECT project_id, parent_id, order_key, is_done, is_backlog FROM tasks
                 WHERE id = ?1 AND deleted_at IS NULL",
                [id],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )
            .optional()
            .map_err(|error| error.to_string())?;
        let (project_id, parent_id, order_key, is_done, is_backlog) =
            current.ok_or_else(|| "Tarefa não encontrada.".to_owned())?;
        if parent_id.is_none() && is_done && !is_backlog {
            return Ok(false);
        }

        if direction == "top" || direction == "bottom" {
            let order_sql = if parent_id.is_none() {
                "SELECT id, order_key FROM tasks WHERE project_id = ?1 AND parent_id IS ?2
                 AND is_backlog = ?3 AND deleted_at IS NULL ORDER BY order_key DESC"
            } else {
                "SELECT id, order_key FROM tasks WHERE project_id = ?1 AND parent_id IS ?2
                 AND is_backlog = ?3 AND deleted_at IS NULL ORDER BY order_key ASC"
            };
            let siblings: Vec<(String, i64)> = {
                let mut statement = transaction
                    .prepare(order_sql)
                    .map_err(|error| error.to_string())?;
                let result = statement
                    .query_map(params![project_id, parent_id, is_backlog], |row| {
                        Ok((row.get(0)?, row.get(1)?))
                    })
                    .map_err(|error| error.to_string())?
                    .collect::<rusqlite::Result<_>>()
                    .map_err(|error| error.to_string())?;
                result
            };
            let current_index = siblings
                .iter()
                .position(|(task_id, _)| task_id == id)
                .ok_or_else(|| "Tarefa não encontrada na lista.".to_owned())?;
            let target_index = if direction == "top" {
                0
            } else {
                siblings.len() - 1
            };
            if current_index == target_index {
                return Ok(false);
            }
            let mut reordered: Vec<&str> = siblings
                .iter()
                .map(|(task_id, _)| task_id.as_str())
                .collect();
            let moved_id = reordered.remove(current_index);
            reordered.insert(target_index, moved_id);
            for (task_id, (_, key)) in reordered.into_iter().zip(siblings.iter()) {
                transaction
                    .execute(
                        "UPDATE tasks SET order_key = ?1 WHERE id = ?2",
                        params![key, task_id],
                    )
                    .map_err(|error| error.to_string())?;
            }
            transaction.commit().map_err(|error| error.to_string())?;
            return Ok(true);
        }

        // A lista principal é descendente; as subtarefas são ascendentes.
        let toward_greater = (parent_id.is_none() && direction == "up")
            || (parent_id.is_some() && direction == "down");
        let neighbor_sql = if toward_greater {
            "SELECT id, order_key FROM tasks WHERE project_id = ?1 AND parent_id IS ?2
             AND is_backlog = ?4 AND deleted_at IS NULL AND order_key > ?3 ORDER BY order_key ASC LIMIT 1"
        } else {
            "SELECT id, order_key FROM tasks WHERE project_id = ?1 AND parent_id IS ?2
             AND is_backlog = ?4 AND deleted_at IS NULL AND order_key < ?3 ORDER BY order_key DESC LIMIT 1"
        };
        let neighbor: Option<(String, i64)> = transaction
            .query_row(
                neighbor_sql,
                params![project_id, parent_id, order_key, is_backlog],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        let Some((neighbor_id, neighbor_order)) = neighbor else {
            return Ok(false);
        };

        transaction
            .execute(
                "UPDATE tasks SET order_key = CASE id WHEN ?1 THEN ?2 WHEN ?3 THEN ?4 END
                 WHERE id IN (?1, ?3)",
                params![id, neighbor_order, neighbor_id, order_key],
            )
            .map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(true)
    }

    pub fn delete(&self, id: &str) -> Result<Task, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND deleted_at IS NULL)",
                [id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Tarefa não encontrada.".to_owned());
        }
        let group = Uuid::now_v7().to_string();
        transaction
            .execute(
                "UPDATE tasks SET deleted_at = ?1, delete_group = ?2
                 WHERE (id = ?3 OR parent_id = ?3) AND deleted_at IS NULL",
                params![now_ms()?, group, id],
            )
            .map_err(|error| error.to_string())?;
        let task = read_task(&transaction, id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(task)
    }

    pub fn restore(&self, id: &str) -> Result<Task, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let group: Option<String> = transaction
            .query_row(
                "SELECT delete_group FROM tasks WHERE id = ?1 AND deleted_at IS NOT NULL",
                [id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?
            .flatten();
        let group = group.ok_or_else(|| "Tarefa não encontrada.".to_owned())?;
        let parent_deleted: bool = transaction
            .query_row(
                "SELECT EXISTS(
                   SELECT 1 FROM tasks child JOIN tasks parent ON child.parent_id = parent.id
                   WHERE child.id = ?1 AND parent.deleted_at IS NOT NULL
                 )",
                [id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if parent_deleted {
            return Err("A tarefa principal está eliminada.".to_owned());
        }
        transaction
            .execute(
                "UPDATE tasks SET deleted_at = NULL, delete_group = NULL
                 WHERE delete_group = ?1 AND deleted_at IS NOT NULL",
                [group],
            )
            .map_err(|error| error.to_string())?;
        let task = read_task(&transaction, id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(task)
    }
}

pub(super) fn read_today_order(connection: &Connection, day: &str) -> Result<Vec<String>, String> {
    let value: Option<String> = connection
        .query_row(
            "SELECT value FROM app_state WHERE key = 'today_order'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    let Some(value) = value else {
        return Ok(Vec::new());
    };
    let order: TodayOrder = serde_json::from_str(&value).map_err(|error| error.to_string())?;
    Ok(if order.day == day {
        order.ids
    } else {
        Vec::new()
    })
}

pub(super) fn list_for_today_on(
    connection: &Connection,
    day: &str,
    start_ms: i64,
    end_ms: i64,
) -> Result<Vec<Task>, String> {
    let mut statement = connection
        .prepare(
            "SELECT id, title, created, is_done, done_on, project_id, parent_id, is_backlog, due_day, due_with_time, notes, time_spent, time_estimate
             FROM tasks WHERE deleted_at IS NULL AND archived_day IS NULL
               AND EXISTS (SELECT 1 FROM projects p WHERE p.id = tasks.project_id AND p.is_archived = 0)
               AND ((is_done = 0 AND (
                   (due_with_time IS NOT NULL AND due_with_time >= ?2 AND due_with_time < ?3)
                   OR (due_with_time IS NULL AND due_day = ?1)))
                 OR (is_done = 1 AND (
                   due_day = ?1
                   OR (due_with_time >= ?2 AND due_with_time < ?3)
                   OR (done_on >= ?2 AND done_on < ?3))))
             ORDER BY (parent_id IS NOT NULL) ASC,
               CASE WHEN parent_id IS NULL THEN order_key END DESC,
               CASE WHEN parent_id IS NOT NULL THEN order_key END ASC",
        )
        .map_err(|error| error.to_string())?;
    let tasks: Vec<Task> = statement
        .query_map(params![day, start_ms, end_ms], task_from_row)
        .map_err(|error| error.to_string())?
        .collect::<rusqlite::Result<_>>()
        .map_err(|error| error.to_string())?;
    let mut tasks = tasks;
    attach_tags(connection, &mut tasks).map_err(|error| error.to_string())?;
    let visible_ids: HashSet<String> = tasks.iter().map(|task| task.id.clone()).collect();
    let ranks: HashMap<String, usize> = read_today_order(connection, day)?
        .into_iter()
        .enumerate()
        .map(|(index, id)| (id, index))
        .collect();
    let mut roots = Vec::new();
    let mut children: HashMap<String, Vec<Task>> = HashMap::new();
    for task in tasks {
        if let Some(parent) = task
            .parent_id
            .as_ref()
            .filter(|parent| visible_ids.contains(parent.as_str()))
            .cloned()
        {
            children.entry(parent).or_default().push(task);
        } else {
            roots.push(task);
        }
    }
    roots.sort_by(|left, right| {
        left.is_done.cmp(&right.is_done).then_with(|| {
            if left.is_done {
                right.done_on.cmp(&left.done_on)
            } else {
                match (ranks.get(&left.id), ranks.get(&right.id)) {
                    (Some(a), Some(b)) => a.cmp(b),
                    (Some(_), None) => std::cmp::Ordering::Less,
                    (None, Some(_)) => std::cmp::Ordering::Greater,
                    (None, None) => std::cmp::Ordering::Equal,
                }
            }
        })
    });
    let mut ordered = Vec::new();
    for root in roots {
        let nested = children.remove(&root.id).unwrap_or_default();
        ordered.push(root);
        ordered.extend(nested);
    }
    Ok(ordered)
}

pub(super) fn read_repeat_rule(
    connection: &Connection,
    task_id: &str,
) -> Result<Option<RepeatRule>, String> {
    let payload: Option<String> = connection
        .query_row(
            "SELECT payload FROM repeat_rules WHERE task_id = ?1",
            [task_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| error.to_string())?;
    payload
        .map(|value| serde_json::from_str(&value).map_err(|error| error.to_string()))
        .transpose()
}

pub(super) fn create_next_repeat_task(
    connection: &Connection,
    task_id: &str,
    completed_day: &str,
) -> Result<(), String> {
    let Some(mut rule) = read_repeat_rule(connection, task_id)? else {
        return Ok(());
    };
    if rule.paused {
        return Ok(());
    }
    let source = read_task(connection, task_id)?;
    let after = source
        .due_day
        .as_deref()
        .unwrap_or(&rule.anchor_day)
        .max(completed_day);
    let Some(day) = next_repeat_day(&rule, &rule.anchor_day, after)? else {
        connection
            .execute("DELETE FROM repeat_rules WHERE id = ?1", [&rule.id])
            .map_err(|error| error.to_string())?;
        return Ok(());
    };
    let next_id = Uuid::now_v7().to_string();
    let created = now_ms()?;
    let order: i64 = connection
        .query_row(
            "SELECT COALESCE(MAX(order_key), 0) + 1 FROM tasks",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    connection.execute(
        "INSERT INTO tasks (id, title, created, is_done, order_key, project_id, is_backlog, due_day, notes, time_estimate)
         VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![next_id, source.title, created, order, source.project_id, source.is_backlog, day, source.notes, source.time_estimate],
    ).map_err(|error| error.to_string())?;
    connection.execute("INSERT INTO task_tags (task_id, tag_id) SELECT ?1, tag_id FROM task_tags WHERE task_id = ?2", params![next_id, task_id]).map_err(|error| error.to_string())?;
    rule.task_id = next_id.clone();
    let payload = serde_json::to_string(&rule).map_err(|error| error.to_string())?;
    connection
        .execute(
            "UPDATE repeat_rules SET task_id = ?1, payload = ?2 WHERE id = ?3",
            params![next_id, payload, rule.id],
        )
        .map_err(|error| error.to_string())?;
    Ok(())
}

pub(super) fn ensure_changed(changed: usize) -> Result<(), String> {
    if changed == 1 {
        Ok(())
    } else {
        Err("Tarefa não encontrada.".to_owned())
    }
}

pub(super) fn read_task(connection: &Connection, id: &str) -> Result<Task, String> {
    let mut task = connection
        .query_row(
            "SELECT id, title, created, is_done, done_on, project_id, parent_id, is_backlog, due_day, due_with_time, notes, time_spent, time_estimate FROM tasks WHERE id = ?1",
            [id],
            task_from_row,
        )
        .map_err(|error| error.to_string())?;
    attach_tags(connection, std::slice::from_mut(&mut task)).map_err(|error| error.to_string())?;
    Ok(task)
}

pub(super) fn sortable_title(title: &str) -> String {
    title
        .to_lowercase()
        .chars()
        .map(|character| match character {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'ç' => 'c',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ñ' => 'n',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            other => other,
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
    fn task_deadlines_attachments_and_archive_survive_backup() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Preparar entrega").unwrap();
        let child = store.create_subtask(&task.id, "Conferir ficheiro").unwrap();
        assert_eq!(
            store
                .set_task_deadline(&task.id, Some("2026-12-28"))
                .unwrap()
                .as_deref(),
            Some("2026-12-28")
        );
        assert!(store
            .set_task_deadline(&task.id, Some("2026-02-30"))
            .is_err());
        let attachment = store
            .add_task_attachment(&task.id, "brief.txt", "text/plain", b"conteudo".to_vec())
            .unwrap();
        assert_eq!(
            store
                .read_task_attachment(&task.id, &attachment.id)
                .unwrap()
                .bytes,
            b"conteudo"
        );
        assert_eq!(store.list_task_attachments(&task.id).unwrap()[0].size, 8);
        assert!(store
            .add_task_attachment(&task.id, "../bad", "text/plain", vec![1])
            .is_err());
        store.set_done(&task.id, true).unwrap();
        let document = read_backup_document(&store.connect().unwrap()).unwrap();
        validate_backup(&document).unwrap();
        assert_eq!(document.task_deadlines.len(), 1);
        assert_eq!(document.task_attachments.len(), 1);
        let connection = store.connect().unwrap();
        let transaction = connection.unchecked_transaction().unwrap();
        write_backup_document(&transaction, &document).unwrap();
        transaction.commit().unwrap();
        assert_eq!(
            store.task_deadline(&task.id).unwrap().as_deref(),
            Some("2026-12-28")
        );
        assert_eq!(
            store
                .read_task_attachment(&task.id, &attachment.id)
                .unwrap()
                .bytes,
            b"conteudo"
        );
        assert_eq!(
            store
                .archive_completed_tasks(&[task.id.clone()], "2026-12-21")
                .unwrap(),
            2
        );
        assert!(store.list_for_project(INBOX_PROJECT_ID).unwrap().is_empty());
        assert_eq!(store.list_archived_tasks("2026-12-21").unwrap().len(), 2);
        assert!(store
            .archive_completed_tasks(&[child.id], "2026-12-21")
            .is_err());
        assert!(store
            .delete_task_attachment(&task.id, &attachment.id)
            .unwrap());
        assert!(store.list_task_attachments(&task.id).unwrap().is_empty());
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn task_survives_reopening_the_store() {
        let path = test_path();
        let first = TaskStore::new(path.clone()).unwrap();
        let created = first.create("  First task  ").unwrap();
        assert_eq!(created.title, "First task");
        assert!(first.create("   ").is_err());
        drop(first);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.list().unwrap(), vec![created]);
        assert_eq!(reopened.list().unwrap()[0].project_id, INBOX_PROJECT_ID);
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn scheduling_for_today_preserves_only_a_time_in_the_logical_day() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let current = store.create("Current").unwrap();
        let future = store.create("Future").unwrap();
        store.set_due_with_time(&current.id, Some(150)).unwrap();
        store.set_due_with_time(&future.id, Some(200)).unwrap();
        assert!(store
            .schedule_for_today(&current.id, "bad", 100, 200)
            .is_err());
        assert!(store
            .schedule_for_today(&current.id, "2026-12-07", 200, 200)
            .is_err());
        assert!(store
            .schedule_for_today("missing", "2026-12-07", 100, 200)
            .is_err());

        let kept = store
            .schedule_for_today(&current.id, "2026-12-07", 100, 200)
            .unwrap();
        assert_eq!(kept.due_day.as_deref(), Some("2026-12-07"));
        assert_eq!(kept.due_with_time, Some(150));
        let shifted = store
            .schedule_for_today(&future.id, "2026-12-07", 100, 200)
            .unwrap();
        assert_eq!(shifted.due_day.as_deref(), Some("2026-12-07"));
        assert_eq!(shifted.due_with_time, None);
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened
                .list_for_today("2026-12-07", 100, 200)
                .unwrap()
                .len(),
            2
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn due_day_is_validated_persisted_and_can_be_cleared() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Review").unwrap();
        assert!(store.set_due_day(&task.id, Some("2025-02-29")).is_err());
        assert!(store.set_due_day(&task.id, Some("2026-13-01")).is_err());
        assert!(store.set_due_day(&task.id, Some("2026-1-01")).is_err());
        assert!(store.set_due_day(&task.id, Some("2024-02-29")).is_ok());
        assert_eq!(
            store.list_for_project(INBOX_PROJECT_ID).unwrap()[0]
                .due_day
                .as_deref(),
            Some("2024-02-29")
        );
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened.list_for_project(INBOX_PROJECT_ID).unwrap()[0]
                .due_day
                .as_deref(),
            Some("2024-02-29")
        );
        assert!(reopened
            .set_due_day(&task.id, None)
            .unwrap()
            .due_day
            .is_none());
        assert!(reopened.set_due_day("missing", Some("2026-12-07")).is_err());
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn scheduled_time_replaces_day_and_survives_duplicate_and_restart() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Meeting").unwrap();
        let child = store.create_subtask(&task.id, "Prepare").unwrap();
        store.set_due_day(&task.id, Some("2026-12-07")).unwrap();
        let scheduled = 1_780_936_200_000_i64;
        assert!(store.set_due_with_time(&task.id, Some(-1)).is_err());
        assert!(store
            .set_due_with_time(&task.id, Some(8_640_000_000_000_001))
            .is_err());
        assert!(store.set_due_with_time("missing", Some(scheduled)).is_err());
        let timed = store.set_due_with_time(&task.id, Some(scheduled)).unwrap();
        assert!(timed.due_day.is_none());
        assert_eq!(timed.due_with_time, Some(scheduled));
        store.set_due_with_time(&child.id, Some(scheduled)).unwrap();
        store
            .connect()
            .unwrap()
            .execute(
                "UPDATE tasks SET due_day = '2026-12-07' WHERE id = ?1",
                [&task.id],
            )
            .unwrap();
        assert!(store.list_for_today("2026-12-07", 0, 1).unwrap().is_empty());
        assert_eq!(
            store
                .list_for_today("2026-12-07", scheduled, scheduled + 1)
                .unwrap()
                .len(),
            2
        );
        assert!(store
            .list_for_today("2026-12-07", scheduled + 1, scheduled + 2)
            .unwrap()
            .is_empty());
        let copy = store.duplicate_task(&task.id).unwrap();
        assert_eq!(copy.due_with_time, Some(scheduled));
        let copied_child = store
            .list_for_project(INBOX_PROJECT_ID)
            .unwrap()
            .into_iter()
            .find(|item| item.parent_id.as_deref() == Some(copy.id.as_str()))
            .unwrap();
        assert_eq!(copied_child.due_with_time, Some(scheduled));
        store.set_done(&task.id, true).unwrap();
        assert_eq!(
            store
                .list_for_today("2026-12-07", 0, 1)
                .unwrap()
                .iter()
                .map(|item| item.id.as_str())
                .collect::<Vec<_>>(),
            vec![task.id.as_str()]
        );
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened
                .list_for_today("2026-12-07", scheduled, scheduled + 1)
                .unwrap()
                .len(),
            4
        );
        let day_only = reopened.set_due_day(&task.id, Some("2026-12-07")).unwrap();
        assert_eq!(day_only.due_with_time, None);
        assert_eq!(day_only.due_day.as_deref(), Some("2026-12-07"));
        let cleared = reopened.set_due_with_time(&task.id, None).unwrap();
        assert_eq!(cleared.due_with_time, None);
        assert_eq!(cleared.due_day, None);
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn today_is_virtual_across_projects_backlog_and_subtasks() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let work = store.create_project("Work").unwrap();
        store.set_project_backlog_enabled(&work.id, true).unwrap();
        let inbox = store.create_for_today("Inbox today", "2026-12-07").unwrap();
        let backlog = store.create_in_project("Work today", &work.id).unwrap();
        store.set_due_day(&backlog.id, Some("2026-12-07")).unwrap();
        store.set_task_backlog(&backlog.id, true).unwrap();
        let parent = store.create_in_project("Parent", &work.id).unwrap();
        let child = store.create_subtask(&parent.id, "Child today").unwrap();
        store.set_due_day(&child.id, Some("2026-12-07")).unwrap();
        let tomorrow = store.create_in_project("Tomorrow", &work.id).unwrap();
        store.set_due_day(&tomorrow.id, Some("2026-12-08")).unwrap();
        assert!(store.create_for_today("Invalid", "2026-02-30").is_err());
        assert!(store.list_for_today("2026-02-30", 0, 1).is_err());
        assert!(store.list_for_today("2026-12-07", 10, 10).is_err());
        let today = store.list_for_today("2026-12-07", 0, 1).unwrap();
        assert_eq!(today.len(), 3);
        assert!(today.iter().any(|task| task.id == inbox.id));
        assert!(today
            .iter()
            .any(|task| task.id == backlog.id && task.is_backlog));
        assert!(today.iter().any(
            |task| task.id == child.id && task.parent_id.as_deref() == Some(parent.id.as_str())
        ));
        assert!(!today.iter().any(|task| task.id == tomorrow.id));

        store.set_done(&tomorrow.id, true).unwrap();
        let done_on = store
            .list_for_project(&work.id)
            .unwrap()
            .into_iter()
            .find(|task| task.id == tomorrow.id)
            .unwrap()
            .done_on
            .unwrap();
        assert!(store
            .list_for_today("2026-12-07", done_on - 1, done_on + 1)
            .unwrap()
            .iter()
            .any(|task| task.id == tomorrow.id));
        store.delete(&inbox.id).unwrap();
        assert!(!store
            .list_for_today("2026-12-07", 0, 1)
            .unwrap()
            .iter()
            .any(|task| task.id == inbox.id));
        assert_eq!(
            store.set_active_project_id(TODAY_CONTEXT_ID).unwrap(),
            TODAY_CONTEXT_ID
        );
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.active_project_id().unwrap(), TODAY_CONTEXT_ID);
        assert_eq!(
            reopened.list_for_today("2026-12-07", 0, 1).unwrap().len(),
            2
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn today_order_is_independent_of_projects_and_survives_restart() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Work").unwrap();
        let a = store.create_for_today("A", "2026-12-07").unwrap();
        let b = store.create_in_project("B", &project.id).unwrap();
        store.set_due_day(&b.id, Some("2026-12-07")).unwrap();
        let c = store.create_for_today("C", "2026-12-07").unwrap();
        let ids = |day: &str| {
            store
                .list_for_today(day, 0, 1)
                .unwrap()
                .into_iter()
                .map(|task| task.id)
                .collect::<Vec<_>>()
        };
        assert_eq!(
            ids("2026-12-07"),
            vec![c.id.clone(), b.id.clone(), a.id.clone()]
        );
        assert!(store
            .move_today_task(&a.id, "top", "2026-12-07", 0, 1)
            .unwrap());
        assert_eq!(
            ids("2026-12-07"),
            vec![a.id.clone(), c.id.clone(), b.id.clone()]
        );
        assert!(store
            .move_today_task(&b.id, "up", "2026-12-07", 0, 1)
            .unwrap());
        assert_eq!(
            ids("2026-12-07"),
            vec![a.id.clone(), b.id.clone(), c.id.clone()]
        );
        assert!(store
            .move_today_task(&a.id, "bottom", "2026-12-07", 0, 1)
            .unwrap());
        assert_eq!(
            ids("2026-12-07"),
            vec![b.id.clone(), c.id.clone(), a.id.clone()]
        );
        assert!(store
            .move_today_task(&b.id, "down", "2026-12-07", 0, 1)
            .unwrap());
        assert_eq!(
            ids("2026-12-07"),
            vec![c.id.clone(), b.id.clone(), a.id.clone()]
        );
        assert!(store
            .move_today_task(&b.id, "top", "2026-12-07", 0, 1)
            .unwrap());
        assert_eq!(
            ids("2026-12-07"),
            vec![b.id.clone(), c.id.clone(), a.id.clone()]
        );
        assert!(!store
            .move_today_task(&b.id, "up", "2026-12-07", 0, 1)
            .unwrap());
        assert!(store
            .move_today_task(&b.id, "sideways", "2026-12-07", 0, 1)
            .is_err());
        assert!(store
            .move_today_task("missing", "up", "2026-12-07", 0, 1)
            .is_err());
        assert_eq!(
            store.list_for_project(INBOX_PROJECT_ID).unwrap()[0].id,
            c.id
        );
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let reopened_ids = reopened
            .list_for_today("2026-12-07", 0, 1)
            .unwrap()
            .into_iter()
            .map(|task| task.id)
            .collect::<Vec<_>>();
        assert_eq!(reopened_ids, vec![b.id.clone(), c.id.clone(), a.id.clone()]);
        reopened.set_due_day(&a.id, Some("2026-12-08")).unwrap();
        reopened.set_due_day(&b.id, Some("2026-12-08")).unwrap();
        reopened.set_due_day(&c.id, Some("2026-12-08")).unwrap();
        let next_day_ids = reopened
            .list_for_today("2026-12-08", 0, 1)
            .unwrap()
            .into_iter()
            .map(|task| task.id)
            .collect::<Vec<_>>();
        assert_eq!(next_day_ids, vec![c.id, b.id, a.id]);
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn today_moves_only_visible_unfinished_roots() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let parent = store.create_for_today("Parent", "2026-12-07").unwrap();
        let child = store
            .create_subtask_for_today(&parent.id, "Child", "2026-12-07")
            .unwrap();
        let other = store.create_for_today("Other", "2026-12-07").unwrap();
        assert!(!store
            .move_today_task(&child.id, "up", "2026-12-07", 0, 1)
            .unwrap());
        assert!(store
            .move_today_task(&parent.id, "up", "2026-12-07", 0, 1)
            .unwrap());
        let ordered = store.list_for_today("2026-12-07", 0, 1).unwrap();
        assert_eq!(
            ordered
                .iter()
                .map(|task| task.id.as_str())
                .collect::<Vec<_>>(),
            vec![parent.id.as_str(), child.id.as_str(), other.id.as_str()]
        );
        store.set_done(&parent.id, true).unwrap();
        assert!(!store
            .move_today_task(&parent.id, "top", "2026-12-07", 0, 1)
            .unwrap());
        let after_done = store.list_for_today("2026-12-07", 0, 1).unwrap();
        assert_eq!(after_done[0].id, other.id);
        assert_eq!(after_done[1].id, parent.id);
        assert_eq!(after_done[2].id, child.id);
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn today_subtask_and_duplicate_keep_due_days() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let parent = store.create_for_today("Parent", "2026-12-07").unwrap();
        let child = store
            .create_subtask_for_today(&parent.id, "Child", "2026-12-07")
            .unwrap();
        assert_eq!(child.due_day.as_deref(), Some("2026-12-07"));
        let copy = store.duplicate_task(&parent.id).unwrap();
        assert_eq!(copy.due_day.as_deref(), Some("2026-12-07"));
        let copied_child = store
            .list_for_project(INBOX_PROJECT_ID)
            .unwrap()
            .into_iter()
            .find(|task| task.parent_id.as_deref() == Some(copy.id.as_str()))
            .unwrap();
        assert_eq!(copied_child.due_day.as_deref(), Some("2026-12-07"));
        assert!(store
            .create_subtask_for_today(&parent.id, "Bad", "2026-02-30")
            .is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened.list_for_today("2026-12-07", 0, 1).unwrap().len(),
            4
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn editing_completion_delete_and_undo_survive_restart() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let older = store.create("First task").unwrap();
        let newer = store.create("Second task").unwrap();
        assert_eq!(store.list().unwrap(), vec![newer.clone(), older]);

        let edited = store.update_title(&newer.id, "Edited second task").unwrap();
        assert_eq!(edited.title, "Edited second task");
        assert!(store.update_title(&newer.id, " ").is_err());
        let done = store.set_done(&newer.id, true).unwrap();
        assert!(done.is_done);
        assert!(done.done_on.is_some());
        let reopened = store.set_done(&newer.id, false).unwrap();
        assert!(!reopened.is_done);
        assert_eq!(reopened.done_on, None);

        store.delete(&newer.id).unwrap();
        assert_eq!(store.list().unwrap().len(), 1);
        drop(store);

        let restarted = TaskStore::new(path.clone()).unwrap();
        assert_eq!(restarted.list().unwrap().len(), 1);
        let restored = restarted.restore(&newer.id).unwrap();
        assert_eq!(restored.title, "Edited second task");
        assert_eq!(restarted.list().unwrap()[0], restored);
        assert!(restarted.restore(&newer.id).is_err());
        drop(restarted);
        cleanup(&path);
    }
    #[test]
    fn repeat_completion_creates_one_next_task_and_survives_backup() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Rotina").unwrap();
        let task = store.create_in_project("Ler", &project.id).unwrap();
        let tag = store.create_tag("Pessoal").unwrap();
        store.set_task_tags(&task.id, &[tag.id.clone()]).unwrap();
        store.set_task_notes(&task.id, "Vinte páginas").unwrap();
        store.set_time_estimate(&task.id, Some(1_200_000)).unwrap();
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        let rule = store
            .save_repeat_rule(&task.id, &today, "DAILY", 1, vec![], None, false)
            .unwrap();
        assert_eq!(store.get_repeat_rule(&task.id).unwrap(), Some(rule.clone()));
        assert!(store.set_done(&task.id, true).unwrap().is_done);
        let tasks = store.list_for_project(&project.id).unwrap();
        assert_eq!(tasks.len(), 2);
        let next = tasks.iter().find(|item| item.id != task.id).unwrap();
        assert_eq!(
            next.due_day.as_deref(),
            next_repeat_day(&rule, &today, &today).unwrap().as_deref()
        );
        assert_eq!(next.notes, "Vinte páginas");
        assert_eq!(next.time_estimate, Some(1_200_000));
        assert_eq!(next.tags[0].id, tag.id);
        assert_eq!(
            store.get_repeat_rule(&next.id).unwrap().unwrap().id,
            rule.id
        );
        assert!(store.get_repeat_rule(&task.id).unwrap().is_none());
        store.set_done(&task.id, true).unwrap();
        assert_eq!(store.list_for_project(&project.id).unwrap().len(), 2);
        let backup = read_backup_document(&store.connect().unwrap()).unwrap();
        validate_backup(&backup).unwrap();
        assert_eq!(backup.repeat_rules.len(), 1);
        let mut connection = store.connect().unwrap();
        let transaction = connection.transaction().unwrap();
        write_backup_document(&transaction, &backup).unwrap();
        transaction.commit().unwrap();
        assert_eq!(
            store.get_repeat_rule(&next.id).unwrap().unwrap().id,
            rule.id
        );
        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened.get_repeat_rule(&next.id).unwrap().unwrap().id,
            rule.id
        );
        cleanup(&path);
    }
    #[test]
    fn paused_repeat_can_resume_after_completion_and_deleted_task_keeps_rule_in_backup() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Pausada").unwrap();
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        store
            .save_repeat_rule(&task.id, &today, "DAILY", 1, vec![], None, true)
            .unwrap();
        store.set_done(&task.id, true).unwrap();
        assert_eq!(store.list_for_project(INBOX_PROJECT_ID).unwrap().len(), 1);
        validate_backup(&read_backup_document(&store.connect().unwrap()).unwrap()).unwrap();
        store
            .save_repeat_rule(&task.id, &today, "DAILY", 1, vec![], None, false)
            .unwrap();
        let tasks = store.list_for_project(INBOX_PROJECT_ID).unwrap();
        assert_eq!(tasks.len(), 2);
        let next = tasks.iter().find(|item| item.id != task.id).unwrap();
        store.delete(&next.id).unwrap();
        validate_backup(&read_backup_document(&store.connect().unwrap()).unwrap()).unwrap();
        store.restore(&next.id).unwrap();
        assert!(store.get_repeat_rule(&next.id).unwrap().is_some());
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn task_notes_persist_copy_to_subtasks_and_are_searchable() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let parent = store.create("Planeamento").unwrap();
        let child = store.create_subtask(&parent.id, "Primeiro passo").unwrap();
        assert_eq!(
            store
                .set_task_notes(&parent.id, "Reunião às 10h")
                .unwrap()
                .notes,
            "Reunião às 10h"
        );
        assert_eq!(
            store
                .set_task_notes(&child.id, "Ler relatório")
                .unwrap()
                .notes,
            "Ler relatório"
        );
        let match_notes = store.search_tasks("RELATÓRIO", false).unwrap();
        assert_eq!(match_notes.results.len(), 1);
        assert_eq!(match_notes.results[0].id, child.id);
        assert!(match_notes.results[0].matched_in_notes);
        let duplicate = store.duplicate_task(&parent.id).unwrap();
        assert_eq!(duplicate.notes, "Reunião às 10h");
        let duplicate_children = store.list_for_project(INBOX_PROJECT_ID).unwrap();
        assert!(duplicate_children
            .iter()
            .any(|task| task.parent_id.as_deref() == Some(&duplicate.id)
                && task.notes == "Ler relatório"));
        assert_eq!(
            store
                .search_tasks("relatório", false)
                .unwrap()
                .results
                .len(),
            2
        );
        store.set_task_notes(&child.id, "").unwrap();
        assert_eq!(
            store
                .search_tasks("relatório", false)
                .unwrap()
                .results
                .len(),
            1
        );
        store.delete(&duplicate.id).unwrap();
        assert!(store
            .search_tasks("relatório", false)
            .unwrap()
            .results
            .is_empty());
        assert!(store
            .set_task_notes(&duplicate.id, "Não permitido")
            .is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened
                .list_for_project(INBOX_PROJECT_ID)
                .unwrap()
                .iter()
                .find(|task| task.id == parent.id)
                .unwrap()
                .notes,
            "Reunião às 10h"
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn moving_parent_to_project_keeps_children_and_deleted_child_restorable() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let source = store.create_project("Source").unwrap();
        let target = store.create_project("Target").unwrap();
        let existing = store.create_in_project("Existing", &target.id).unwrap();
        let parent = store.create_in_project("Parent", &source.id).unwrap();
        let child = store.create_subtask(&parent.id, "Child").unwrap();
        let deleted_child = store.create_subtask(&parent.id, "Deleted child").unwrap();
        store.delete(&deleted_child.id).unwrap();

        assert!(store.move_task_to_project(&child.id, &target.id).is_err());
        assert!(store.move_task_to_project(&parent.id, "missing").is_err());
        assert_eq!(store.list_for_project(&source.id).unwrap().len(), 2);
        let moved = store.move_task_to_project(&parent.id, &target.id).unwrap();
        assert_eq!(moved.project_id, target.id);
        assert!(store.list_for_project(&source.id).unwrap().is_empty());
        assert_eq!(
            store.move_task_to_project(&parent.id, &target.id).unwrap(),
            moved
        );
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let target_tasks = reopened.list_for_project(&target.id).unwrap();
        assert_eq!(target_tasks[0].id, parent.id);
        assert_eq!(target_tasks[1].id, existing.id);
        assert_eq!(target_tasks[2].id, child.id);
        assert_eq!(target_tasks[2].project_id, target.id);
        reopened.restore(&deleted_child.id).unwrap();
        let restored = reopened.list_for_project(&target.id).unwrap();
        assert!(restored.iter().any(|task| task.id == deleted_child.id));
        assert!(restored.iter().all(|task| task.project_id == target.id));
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn promoting_subtask_preserves_identity_and_project() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Work").unwrap();
        let parent = store.create_in_project("Parent", &project.id).unwrap();
        let first = store.create_subtask(&parent.id, "First").unwrap();
        let second = store.create_subtask(&parent.id, "Second").unwrap();
        assert!(store.promote_subtask(&parent.id).is_err());
        assert!(store.promote_subtask("missing").is_err());
        let promoted = store.promote_subtask(&first.id).unwrap();
        assert_eq!(promoted.id, first.id);
        assert_eq!(promoted.project_id, project.id);
        assert!(promoted.parent_id.is_none());
        assert!(store.promote_subtask(&first.id).is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let tasks = reopened.list_for_project(&project.id).unwrap();
        assert_eq!(tasks[0].id, first.id);
        assert_eq!(tasks[1].id, parent.id);
        assert_eq!(tasks[2].id, second.id);
        assert_eq!(tasks[2].parent_id.as_deref(), Some(parent.id.as_str()));
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn reordering_stays_within_project_and_parent_and_survives_restart() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Work").unwrap();
        let first = store.create_in_project("First", &project.id).unwrap();
        let second = store.create_in_project("Second", &project.id).unwrap();
        let other = store.create("Inbox").unwrap();
        let first_child = store.create_subtask(&first.id, "Child 1").unwrap();
        let second_child = store.create_subtask(&first.id, "Child 2").unwrap();
        let other_child = store.create_subtask(&second.id, "Other child").unwrap();

        assert_eq!(
            store.list_for_project(&project.id).unwrap()[0].id,
            second.id
        );
        assert!(store.move_task(&first.id, "up").unwrap());
        assert!(!store.move_task(&first.id, "up").unwrap());
        assert!(store.move_task(&second_child.id, "up").unwrap());
        assert!(!store.move_task(&second_child.id, "up").unwrap());
        assert!(store.move_task(&first_child.id, "up").unwrap());
        assert!(store.move_task(&first_child.id, "down").unwrap());
        assert!(store.move_task(&second_child.id, "down").unwrap());
        assert!(store.move_task(&first.id, "down").unwrap());
        assert!(store.move_task(&first.id, "sideways").is_err());
        assert!(store.move_task("missing", "up").is_err());
        store.set_done(&first.id, true).unwrap();
        assert!(!store.move_task(&first.id, "up").unwrap());

        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        let work = reopened.list_for_project(&project.id).unwrap();
        assert_eq!(work[0].id, second.id);
        assert_eq!(work[1].id, first.id);
        assert_eq!(
            work.iter()
                .filter(|task| task.parent_id.as_deref() == Some(first.id.as_str()))
                .map(|task| task.id.as_str())
                .collect::<Vec<_>>(),
            vec![first_child.id.as_str(), second_child.id.as_str()]
        );
        assert_eq!(
            work.iter()
                .filter(|task| task.parent_id.as_deref() == Some(second.id.as_str()))
                .map(|task| task.id.as_str())
                .collect::<Vec<_>>(),
            vec![other_child.id.as_str()]
        );
        assert_eq!(
            reopened.list_for_project(INBOX_PROJECT_ID).unwrap()[0].id,
            other.id
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn move_to_top_and_bottom_keeps_other_siblings_in_order() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let a = store.create("A").unwrap();
        let b = store.create("B").unwrap();
        let c = store.create("C").unwrap();
        assert!(store.move_task(&a.id, "top").unwrap());
        assert_eq!(
            store
                .list_for_project(INBOX_PROJECT_ID)
                .unwrap()
                .iter()
                .map(|task| task.id.as_str())
                .collect::<Vec<_>>(),
            vec![a.id.as_str(), c.id.as_str(), b.id.as_str()]
        );
        assert!(!store.move_task(&a.id, "top").unwrap());
        assert!(store.move_task(&a.id, "bottom").unwrap());

        let one = store.create_subtask(&b.id, "One").unwrap();
        let two = store.create_subtask(&b.id, "Two").unwrap();
        let three = store.create_subtask(&b.id, "Three").unwrap();
        assert!(store.move_task(&three.id, "top").unwrap());
        assert_eq!(
            store
                .list_for_project(INBOX_PROJECT_ID)
                .unwrap()
                .iter()
                .filter(|task| task.parent_id.as_deref() == Some(b.id.as_str()))
                .map(|task| task.id.as_str())
                .collect::<Vec<_>>(),
            vec![three.id.as_str(), one.id.as_str(), two.id.as_str()]
        );
        assert!(store.move_task(&three.id, "bottom").unwrap());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let tasks = reopened.list_for_project(INBOX_PROJECT_ID).unwrap();
        assert_eq!(
            tasks
                .iter()
                .filter(|task| task.parent_id.is_none())
                .map(|task| task.id.as_str())
                .collect::<Vec<_>>(),
            vec![c.id.as_str(), b.id.as_str(), a.id.as_str()]
        );
        assert_eq!(
            tasks
                .iter()
                .filter(|task| task.parent_id.as_deref() == Some(b.id.as_str()))
                .map(|task| task.id.as_str())
                .collect::<Vec<_>>(),
            vec![one.id.as_str(), two.id.as_str(), three.id.as_str()]
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn duplicate_copies_visible_children_atomically_and_keeps_source() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Work").unwrap();
        let parent = store.create_in_project("Review", &project.id).unwrap();
        let first = store.create_subtask(&parent.id, "First").unwrap();
        let done = store.create_subtask(&parent.id, "Done").unwrap();
        let removed = store.create_subtask(&parent.id, "Removed").unwrap();
        store.set_done(&done.id, true).unwrap();
        store.delete(&removed.id).unwrap();

        let copy = store.duplicate_task(&parent.id).unwrap();
        assert_eq!(copy.title, "Review (copy)");
        assert_eq!(copy.project_id, project.id);
        assert!(!copy.is_done);
        assert!(store.duplicate_task(&done.id).is_err());
        store.set_done(&parent.id, true).unwrap();
        assert!(store.duplicate_task(&parent.id).is_err());
        assert!(store.create_subtask(&parent.id, "Late child").is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let tasks = reopened.list_for_project(&project.id).unwrap();
        let copied_children: Vec<_> = tasks
            .iter()
            .filter(|task| task.parent_id.as_deref() == Some(copy.id.as_str()))
            .collect();
        assert_eq!(copied_children.len(), 2);
        assert_eq!(copied_children[0].title, first.title);
        assert_eq!(copied_children[1].title, done.title);
        assert!(copied_children[1].is_done);
        assert!(copied_children[1].done_on.is_some());
        assert!(tasks.iter().any(|task| task.id == parent.id));
        assert!(tasks.iter().any(|task| task.id == first.id));
        assert!(tasks.iter().any(|task| task.id == done.id));
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn subtasks_keep_parent_project_and_delete_with_parent() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Work").unwrap();
        let parent = store.create_in_project("Parent", &project.id).unwrap();
        let first = store.create_subtask(&parent.id, "First").unwrap();
        let second = store.create_subtask(&parent.id, "Second").unwrap();
        assert_eq!(first.parent_id.as_deref(), Some(parent.id.as_str()));
        assert_eq!(first.project_id, project.id);
        assert_eq!(
            store.list_for_project(&project.id).unwrap(),
            vec![parent.clone(), first.clone(), second.clone()]
        );
        assert!(store.create_subtask(&first.id, "Nested").is_err());

        store.delete(&first.id).unwrap();
        store.delete(&parent.id).unwrap();
        assert!(store.list_for_project(&project.id).unwrap().is_empty());
        drop(store);

        let restarted = TaskStore::new(path.clone()).unwrap();
        restarted.restore(&parent.id).unwrap();
        assert_eq!(
            restarted.list_for_project(&project.id).unwrap(),
            vec![parent, second]
        );
        restarted.restore(&first.id).unwrap();
        assert_eq!(restarted.list_for_project(&project.id).unwrap().len(), 3);
        drop(restarted);
        cleanup(&path);
    }
    #[test]
    fn nesting_moves_a_task_under_another_root_and_validates_rules() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Casa").unwrap();
        let parent = store.create_in_project("Parent", &project.id).unwrap();
        let existing_child = store.create_subtask(&parent.id, "Child").unwrap();
        let source = store.create_in_project("Source", &project.id).unwrap();
        let other = store.create_in_project("Other", &project.id).unwrap();
        let finished = store.create_in_project("Finished", &project.id).unwrap();
        store.set_done(&finished.id, true).unwrap();
        let foreign = store.create("Inbox task").unwrap();
        let with_child = store.create_in_project("With child", &project.id).unwrap();
        store.create_subtask(&with_child.id, "Inner").unwrap();
        let into_child = store.create_in_project("Into child", &project.id).unwrap();
        assert!(store.nest_task(&into_child.id, &with_child.id).is_ok());

        assert!(store.nest_task(&source.id, &source.id).is_err());
        assert!(store.nest_task(&existing_child.id, &parent.id).is_err());
        assert!(store.nest_task(&source.id, &existing_child.id).is_err());
        assert!(store.nest_task(&source.id, &finished.id).is_err());
        assert!(store.nest_task(&source.id, &foreign.id).is_err());

        // Uma tarefa com subtarefas move a família inteira.
        let family = store.nest_task(&with_child.id, &parent.id).unwrap();
        assert_eq!(family.parent_id.as_deref(), Some(parent.id.as_str()));
        let family_children: Vec<String> = store
            .list_for_project(&project.id)
            .unwrap()
            .into_iter()
            .filter(|task| task.parent_id.as_deref() == Some(with_child.id.as_str()))
            .map(|task| task.id)
            .collect();
        assert_eq!(family_children.len(), 2);
        assert!(family_children.contains(&into_child.id));

        let nested = store.nest_task(&source.id, &parent.id).unwrap();
        assert_eq!(nested.parent_id.as_deref(), Some(parent.id.as_str()));
        let grouped = store.list_for_project(&project.id).unwrap();
        let child_ids: Vec<&str> = grouped
            .iter()
            .filter(|task| task.parent_id.as_deref() == Some(parent.id.as_str()))
            .map(|task| task.id.as_str())
            .collect();
        assert_eq!(
            child_ids,
            vec![
                existing_child.id.as_str(),
                with_child.id.as_str(),
                source.id.as_str()
            ]
        );
        assert!(!nested.is_backlog);
        store
            .set_project_backlog_enabled(&project.id, true)
            .unwrap();
        let in_backlog = store
            .create_in_project("Backlog parent", &project.id)
            .unwrap();
        store.set_task_backlog(&in_backlog.id, true).unwrap();
        let nested_backlog = store.nest_task(&other.id, &in_backlog.id).unwrap();
        assert!(nested_backlog.is_backlog);
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let reopened_task = reopened
            .list()
            .unwrap()
            .into_iter()
            .find(|task| task.id == source.id)
            .unwrap();
        assert_eq!(reopened_task.parent_id.as_deref(), Some(parent.id.as_str()));
        assert_eq!(
            reopened.promote_subtask(&source.id).unwrap().parent_id,
            None
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn time_estimate_is_validated_copied_and_exported() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Estimada").unwrap();
        let child = store.create_subtask(&task.id, "Filha").unwrap();
        assert!(store.set_time_estimate(&task.id, Some(-1)).is_err());
        assert!(store
            .set_time_estimate(&task.id, Some(4_000_000_000))
            .is_err());
        assert!(store.set_time_estimate("missing", Some(1000)).is_err());
        assert_eq!(
            store
                .set_time_estimate(&task.id, Some(3_600_000))
                .unwrap()
                .time_estimate,
            Some(3_600_000)
        );
        store.set_time_estimate(&child.id, Some(900_000)).unwrap();
        let cleared = store.set_time_estimate(&child.id, Some(0)).unwrap();
        assert_eq!(cleared.time_estimate, None);

        let duplicate = store.duplicate_task(&task.id).unwrap();
        assert_eq!(duplicate.time_estimate, Some(3_600_000));
        let duplicated_child = store
            .list_for_project(INBOX_PROJECT_ID)
            .unwrap()
            .into_iter()
            .find(|item| item.parent_id.as_deref() == Some(duplicate.id.as_str()))
            .unwrap();
        assert_eq!(duplicated_child.time_estimate, None);

        let summary = store.export_backup().unwrap();
        store.set_time_estimate(&task.id, None).unwrap();
        store.import_backup(&summary.name).unwrap();
        let restored = store
            .list()
            .unwrap()
            .into_iter()
            .find(|item| item.id == task.id)
            .unwrap();
        assert_eq!(restored.time_estimate, Some(3_600_000));
        drop(store);
        cleanup(&path);
    }
}
