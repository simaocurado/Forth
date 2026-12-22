use super::habits::read_habits;
use super::ideas::validate_calendar_block;
use super::saved_views::read_saved_views;
use super::saved_views::validate_saved_view;
use super::TaskStore;
use crate::db::now_ms;
use crate::models::*;
use crate::repeat::validate as validate_repeat_rule;
use crate::repeat::RepeatRule;
use crate::validation::*;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::time::UNIX_EPOCH;
use uuid::Uuid;

impl TaskStore {
    pub fn backups_dir(&self) -> PathBuf {
        self.path
            .parent()
            .map(|parent| parent.join("backups"))
            .unwrap_or_else(|| PathBuf::from("backups"))
    }

    pub fn export_backup(&self) -> Result<BackupSummary, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let document = read_backup_document(&connection)?;
        let name = format!("forth-backup-{}.json", now_ms()?);
        let directory = self.backups_dir();
        fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
        let contents =
            serde_json::to_string_pretty(&document).map_err(|error| error.to_string())?;
        fs::write(directory.join(&name), contents).map_err(|error| error.to_string())?;
        Ok(BackupSummary {
            name,
            created_at: document.created_at,
            tasks: document.tasks.len(),
            projects: document.projects.len(),
            tags: document.tags.len(),
        })
    }

    pub fn list_backups(&self) -> Result<Vec<BackupFile>, String> {
        let directory = self.backups_dir();
        if !directory.exists() {
            return Ok(Vec::new());
        }
        let mut backups = Vec::new();
        for entry in fs::read_dir(&directory).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
                continue;
            };
            if !name.ends_with(".json") {
                continue;
            }
            let metadata = entry.metadata().map_err(|error| error.to_string())?;
            let created_at = metadata
                .modified()
                .ok()
                .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                .map(|duration| duration.as_millis() as i64)
                .unwrap_or_default();
            backups.push(BackupFile {
                name: name.to_owned(),
                created_at,
                size: metadata.len(),
            });
        }
        backups.sort_by(|left, right| right.created_at.cmp(&left.created_at));
        Ok(backups)
    }

    pub fn import_backup(&self, name: &str) -> Result<ImportSummary, String> {
        validate_backup_name(name)?;
        let path = self.backups_dir().join(name);
        let contents = fs::read_to_string(&path).map_err(|error| error.to_string())?;
        let document: BackupDocument =
            serde_json::from_str(&contents).map_err(|error| format!("Backup ilegível: {error}"))?;
        validate_backup(&document)?;
        let safety_copy = self.make_safety_copy()?;
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        write_backup_document(&transaction, &document)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(ImportSummary {
            tasks: document.tasks.len(),
            projects: document.projects.len(),
            tags: document.tags.len(),
            safety_copy,
            skipped: Vec::new(),
        })
    }

    fn make_safety_copy(&self) -> Result<Option<String>, String> {
        let copy_name = format!("pre-import-{}.sqlite3", now_ms()?);
        let copy_path = self.backups_dir().join(&copy_name);
        fs::create_dir_all(self.backups_dir()).map_err(|error| error.to_string())?;
        fs::copy(&self.path, &copy_path).map_err(|error| error.to_string())?;
        Ok(Some(copy_name))
    }

    pub fn import_super_productivity_backup(&self, name: &str) -> Result<ImportSummary, String> {
        validate_backup_name(name)?;
        let path = self.backups_dir().join(name);
        let contents = fs::read_to_string(&path).map_err(|error| error.to_string())?;
        let value: serde_json::Value = serde_json::from_str(&contents)
            .map_err(|error| format!("Backup do Super Productivity ilegível: {error}"))?;
        let data_value = value
            .get("data")
            .ok_or_else(|| "O ficheiro não tem uma secção \"data\".".to_owned())?
            .clone();
        if data_value.get("task").is_none() || data_value.get("project").is_none() {
            return Err("O backup não parece vir do Super Productivity.".to_owned());
        }
        let mut skipped = Vec::new();
        if let Some(object) = data_value.as_object() {
            for key in object.keys() {
                if matches!(key.as_str(), "project" | "task" | "tag") {
                    continue;
                }
                let non_empty = match object.get(key) {
                    Some(serde_json::Value::Object(inner)) => {
                        inner
                            .get("ids")
                            .and_then(|ids| ids.as_array())
                            .map(|ids| !ids.is_empty())
                            .unwrap_or(false)
                            || inner
                                .get("entities")
                                .and_then(|entities| entities.as_object())
                                .map(|entities| !entities.is_empty())
                                .unwrap_or(false)
                            || !inner.is_empty()
                    }
                    Some(serde_json::Value::Array(items)) => !items.is_empty(),
                    Some(serde_json::Value::Null) | None => false,
                    Some(_) => true,
                };
                if non_empty {
                    skipped.push(key.to_owned());
                }
            }
        }
        let backup: SpBackup = serde_json::from_value(value)
            .map_err(|error| format!("Backup do Super Productivity ilegível: {error}"))?;
        let data = backup
            .data
            .ok_or_else(|| "O ficheiro não contém dados de backup.".to_owned())?;
        let document = super_productivity_document(&data)?;
        validate_backup(&document)?;
        let safety_copy = self.make_safety_copy()?;
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        write_backup_document(&transaction, &document)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(ImportSummary {
            tasks: document.tasks.len(),
            projects: document.projects.len(),
            tags: document.tags.len(),
            safety_copy,
            skipped,
        })
    }
}

pub(crate) fn read_backup_document(connection: &Connection) -> Result<BackupDocument, String> {
    let projects = {
        let mut statement = connection
            .prepare(
                "SELECT id, title, order_key, is_enable_backlog, is_hidden_from_menu, folder_id,
                        is_completed, is_archived, completed_at, icon, color, notes
                 FROM projects ORDER BY order_key ASC, id ASC",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(BackupProject {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    order_key: row.get(2)?,
                    is_enable_backlog: row.get(3)?,
                    is_hidden_from_menu: row.get(4)?,
                    folder_id: row.get(5)?,
                    is_completed: row.get(6)?,
                    is_archived: row.get(7)?,
                    completed_at: row.get(8)?,
                    icon: row.get(9)?,
                    color: row.get(10)?,
                    notes: row.get(11)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let project_folders = {
        let mut statement = connection
            .prepare(
                "SELECT id, title, order_key, parent_id FROM project_folders
                 ORDER BY order_key ASC, id ASC",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(BackupProjectFolder {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    order_key: row.get(2)?,
                    parent_id: row.get(3)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let tasks = {
        let mut statement = connection
            .prepare(
                "SELECT id, title, created, is_done, done_on, deleted_at, delete_group,
                    order_key, project_id, parent_id, is_backlog, due_day, due_with_time,
                    notes, time_spent, time_estimate, archived_day
                 FROM tasks ORDER BY order_key ASC, id ASC",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(BackupTask {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    created: row.get(2)?,
                    is_done: row.get(3)?,
                    done_on: row.get(4)?,
                    deleted_at: row.get(5)?,
                    delete_group: row.get(6)?,
                    order_key: row.get(7)?,
                    project_id: row.get(8)?,
                    parent_id: row.get(9)?,
                    is_backlog: row.get(10)?,
                    due_day: row.get(11)?,
                    due_with_time: row.get(12)?,
                    notes: row.get(13)?,
                    time_spent: row.get(14)?,
                    time_estimate: row.get(15)?,
                    archived_day: row.get(16)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let tags = {
        let mut statement = connection
            .prepare("SELECT id, title, created FROM tags ORDER BY title COLLATE NOCASE ASC")
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(BackupTag {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    created: row.get(2)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let task_tags = {
        let mut statement = connection
            .prepare("SELECT task_id, tag_id FROM task_tags ORDER BY task_id, tag_id")
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(BackupTaskTag {
                    task_id: row.get(0)?,
                    tag_id: row.get(1)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let task_time = {
        let mut statement = connection
            .prepare("SELECT task_id, day, ms FROM task_time ORDER BY day ASC, task_id ASC")
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(BackupTaskTime {
                    task_id: row.get(0)?,
                    day: row.get(1)?,
                    ms: row.get(2)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let habits = read_habits(connection)?;
    let habit_entries = {
        let mut statement = connection
            .prepare("SELECT habit_id, day, value FROM habit_entries ORDER BY day, habit_id")
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(HabitEntry {
                    habit_id: row.get(0)?,
                    day: row.get(1)?,
                    value: row.get(2)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let day_reviews = {
        let mut statement = connection.prepare("SELECT day, impact, energy, reflection, next_day_capacity_min, finished_at FROM day_reviews ORDER BY day").map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(DayReview {
                    day: row.get(0)?,
                    impact: row.get(1)?,
                    energy: row.get(2)?,
                    reflection: row.get(3)?,
                    next_day_capacity_min: row.get(4)?,
                    finished_at: row.get(5)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let repeat_rules = {
        let mut statement = connection
            .prepare("SELECT payload FROM repeat_rules ORDER BY id")
            .map_err(|error| error.to_string())?;
        let payloads = statement
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|error| error.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?;
        payloads
            .into_iter()
            .map(|value| {
                serde_json::from_str::<RepeatRule>(&value).map_err(|error| error.to_string())
            })
            .collect::<Result<Vec<_>, _>>()?
    };
    let task_deadlines = {
        let mut statement = connection
            .prepare("SELECT task_id, day FROM task_deadlines ORDER BY task_id")
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(TaskDeadline {
                    task_id: row.get(0)?,
                    day: row.get(1)?,
                })
            })
            .map_err(|error| error.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?;
        rows
    };
    let task_attachments = {
        let mut statement = connection.prepare("SELECT id, task_id, name, mime_type, bytes, created FROM task_attachments ORDER BY id").map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(TaskAttachment {
                    id: row.get(0)?,
                    task_id: row.get(1)?,
                    name: row.get(2)?,
                    mime_type: row.get(3)?,
                    bytes: row.get(4)?,
                    created: row.get(5)?,
                })
            })
            .map_err(|error| error.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?;
        rows
    };
    let idea_attachments = {
        let mut statement = connection
            .prepare("SELECT id, note_id, name, mime_type, bytes, created FROM idea_attachments ORDER BY id")
            .map_err(|error| error.to_string())?;
        let attachments = statement
            .query_map([], |row| {
                Ok(IdeaAttachment {
                    id: row.get(0)?,
                    note_id: row.get(1)?,
                    name: row.get(2)?,
                    mime_type: row.get(3)?,
                    bytes: row.get(4)?,
                    created: row.get(5)?,
                })
            })
            .map_err(|error| error.to_string())?;
        attachments
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let idea_notes = {
        let mut statement = connection
            .prepare("SELECT id, title, body, created, updated FROM idea_notes ORDER BY id")
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(IdeaNote {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    body: row.get(2)?,
                    created: row.get(3)?,
                    updated: row.get(4)?,
                    attachment_count: 0,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let calendar_blocks = {
        let mut statement = connection.prepare("SELECT id, title, day, weekday, start_minute, end_minute, source, external_uid FROM calendar_blocks ORDER BY id").map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(CalendarBlock {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    day: row.get(2)?,
                    weekday: row.get(3)?,
                    start_minute: row.get(4)?,
                    end_minute: row.get(5)?,
                    source: row.get(6)?,
                    external_uid: row.get(7)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    let read_state = |key: &str| -> Result<Option<String>, String> {
        connection
            .query_row("SELECT value FROM app_state WHERE key = ?1", [key], |row| {
                row.get(0)
            })
            .optional()
            .map_err(|error| error.to_string())
    };
    let state = BackupState {
        active_project_id: read_state("active_project_id")?
            .unwrap_or_else(|| INBOX_PROJECT_ID.to_owned()),
        day_start: read_state("day_start")?.unwrap_or_else(|| "00:00".to_owned()),
        today_order: read_state("today_order")?,
        idea_text: read_state("idea_text")?.unwrap_or_default(),
    };
    Ok(BackupDocument {
        format_version: BACKUP_FORMAT_VERSION,
        source: BACKUP_SOURCE.to_owned(),
        created_at: now_ms()?,
        project_folders,
        saved_views: read_saved_views(connection)?,
        projects,
        tasks,
        tags,
        task_tags,
        task_time,
        habits,
        habit_entries,
        day_reviews,
        repeat_rules,
        task_deadlines,
        task_attachments,
        idea_attachments,
        idea_notes,
        calendar_blocks,
        state,
    })
}

pub(crate) fn validate_backup_name(name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.contains('/')
        || name.contains('\\')
        || name.contains("..")
        || !name.ends_with(".json")
    {
        return Err("Nome de backup inválido.".to_owned());
    }
    Ok(())
}

pub(super) fn super_productivity_document(data: &SpData) -> Result<BackupDocument, String> {
    let created_at = now_ms()?;
    let project_collection = data
        .project
        .as_ref()
        .ok_or_else(|| "O backup não tem projetos.".to_owned())?;
    let task_collection = data
        .task
        .as_ref()
        .ok_or_else(|| "O backup não tem tarefas.".to_owned())?;

    fn add_project(
        projects: &mut Vec<BackupProject>,
        project_ids: &mut HashSet<String>,
        project: &SpProject,
        order_key: i64,
    ) {
        if project.is_archived {
            return;
        }
        let title = project.title.trim();
        projects.push(BackupProject {
            id: project.id.clone(),
            title: if title.is_empty() {
                "Projeto importado".to_owned()
            } else {
                title.to_owned()
            },
            order_key,
            is_enable_backlog: !project.backlog_task_ids.is_empty(),
            is_hidden_from_menu: project.is_hidden_from_menu,
            folder_id: None,
            is_completed: false,
            is_archived: false,
            completed_at: None,
            icon: None,
            color: None,
            notes: String::new(),
        });
        project_ids.insert(project.id.clone());
    }
    let mut projects = Vec::new();
    let mut project_ids = HashSet::new();
    for (index, id) in project_collection.ids.iter().enumerate() {
        if let Some(project) = project_collection.entities.get(id) {
            add_project(&mut projects, &mut project_ids, project, index as i64);
        }
    }
    for (index, (_, project)) in project_collection.entities.iter().enumerate() {
        if !project_ids.contains(&project.id) {
            add_project(
                &mut projects,
                &mut project_ids,
                project,
                (project_collection.ids.len() + index) as i64,
            );
        }
    }
    if !project_ids.contains(INBOX_PROJECT_ID) {
        projects.push(BackupProject {
            id: INBOX_PROJECT_ID.to_owned(),
            title: "Inbox".to_owned(),
            order_key: -1,
            is_enable_backlog: false,
            is_hidden_from_menu: false,
            folder_id: None,
            is_completed: false,
            is_archived: false,
            completed_at: None,
            icon: None,
            color: None,
            notes: String::new(),
        });
        project_ids.insert(INBOX_PROJECT_ID.to_owned());
    }
    projects.sort_by_key(|project| project.order_key);

    let mut tags = Vec::new();
    let mut tag_ids = HashSet::new();
    if let Some(collection) = &data.tag {
        for id in &collection.ids {
            if id == TODAY_CONTEXT_ID {
                continue;
            }
            if let Some(tag) = collection.entities.get(id) {
                if tag.title.trim().is_empty() {
                    continue;
                }
                tags.push(BackupTag {
                    id: id.clone(),
                    title: tag.title.trim().to_owned(),
                    created: tag.created.unwrap_or(created_at),
                });
                tag_ids.insert(id.clone());
            }
        }
        for (id, tag) in &collection.entities {
            if id == TODAY_CONTEXT_ID || tag_ids.contains(id) || tag.title.trim().is_empty() {
                continue;
            }
            tags.push(BackupTag {
                id: id.clone(),
                title: tag.title.trim().to_owned(),
                created: tag.created.unwrap_or(created_at),
            });
            tag_ids.insert(id.clone());
        }
    }

    let mut parent_of: HashMap<String, String> = HashMap::new();
    for task in task_collection.entities.values() {
        for child in &task.sub_task_ids {
            parent_of
                .entry(child.clone())
                .or_insert_with(|| task.id.clone());
        }
    }
    let mut order_keys: HashMap<String, i64> = HashMap::new();
    for id in &project_collection.ids {
        if let Some(project) = project_collection.entities.get(id) {
            let length = project.task_ids.len() as i64;
            for (index, task_id) in project.task_ids.iter().enumerate() {
                order_keys.insert(task_id.clone(), length - index as i64);
            }
        }
    }
    for task in task_collection.entities.values() {
        for (index, child) in task.sub_task_ids.iter().enumerate() {
            order_keys.insert(child.clone(), index as i64 + 1);
        }
    }
    let backlog_ids: HashSet<String> = project_collection
        .entities
        .values()
        .flat_map(|project| project.backlog_task_ids.iter().cloned())
        .collect();

    let mut pending: Vec<&SpTask> = task_collection.entities.values().collect();
    pending.sort_by(|left, right| left.id.cmp(&right.id));
    let mut tasks = Vec::new();
    let mut task_time = Vec::new();
    for task in pending {
        if task.is_deleted.is_some() {
            continue;
        }
        let Some(project_id) = task
            .project_id
            .clone()
            .filter(|project_id| project_ids.contains(project_id))
        else {
            continue;
        };
        let title = task.title.trim();
        let mut parent_id = task
            .parent_id
            .clone()
            .or_else(|| parent_of.get(&task.id).cloned());
        if let Some(parent) = &parent_id {
            let valid = task_collection
                .entities
                .get(parent)
                .map(|candidate| {
                    candidate.parent_id.is_none()
                        && !candidate.sub_task_ids.is_empty()
                        && candidate.project_id.as_deref() == Some(project_id.as_str())
                        && parent != &task.id
                })
                .unwrap_or(false);
            if !valid {
                parent_id = None;
            }
        }
        let mut entries: Vec<(&String, &i64)> = task.time_spent_on_day.iter().collect();
        entries.sort_by(|left, right| left.0.cmp(right.0));
        let mut time_spent = 0i64;
        let mut task_entries = Vec::new();
        for (day, ms) in entries {
            valid_day(day)?;
            if *ms < 0 {
                return Err(format!(
                    "O tempo da tarefa {} tem um valor negativo.",
                    task.id
                ));
            }
            if *ms > 0 {
                time_spent += *ms;
                task_entries.push(BackupTaskTime {
                    task_id: task.id.clone(),
                    day: day.clone(),
                    ms: *ms,
                });
            }
        }
        if time_spent == 0 && task.time_spent > 0 {
            time_spent = task.time_spent;
        }
        let due_day = match task.due_day.clone() {
            Some(day) if !day.trim().is_empty() => {
                valid_day(&day)?;
                Some(day)
            }
            _ => None,
        };
        tasks.push(BackupTask {
            id: task.id.clone(),
            title: if title.is_empty() {
                "Tarefa importada".to_owned()
            } else {
                title.to_owned()
            },
            created: task.created.unwrap_or(created_at),
            is_done: task.is_done,
            done_on: task.done_on,
            deleted_at: None,
            archived_day: None,
            delete_group: None,
            order_key: order_keys.get(&task.id).copied().unwrap_or(0),
            project_id,
            parent_id,
            is_backlog: backlog_ids.contains(&task.id),
            due_day,
            due_with_time: task.due_with_time.filter(|value| *value > 0),
            notes: task.notes.clone().unwrap_or_default(),
            time_spent,
            time_estimate: task.time_estimate.filter(|value| *value > 0),
        });
        task_time.extend(task_entries);
    }
    let task_ids: HashSet<String> = tasks.iter().map(|task| task.id.clone()).collect();
    let mut links = Vec::new();
    let mut link_keys = HashSet::new();
    for task in &tasks {
        if let Some(source) = task_collection.entities.get(&task.id) {
            for tag_id in &source.tag_ids {
                if tag_ids.contains(tag_id) && link_keys.insert((task.id.clone(), tag_id.clone())) {
                    links.push(BackupTaskTag {
                        task_id: task.id.clone(),
                        tag_id: tag_id.clone(),
                    });
                }
            }
        }
    }
    if let Some(collection) = &data.tag {
        for (tag_id, tag) in &collection.entities {
            if !tag_ids.contains(tag_id) {
                continue;
            }
            for task_id in &tag.task_ids {
                if task_ids.contains(task_id) && link_keys.insert((task_id.clone(), tag_id.clone()))
                {
                    links.push(BackupTaskTag {
                        task_id: task_id.clone(),
                        tag_id: tag_id.clone(),
                    });
                }
            }
        }
    }

    let active_project_id = projects
        .iter()
        .find(|project| project.id == INBOX_PROJECT_ID)
        .map(|project| project.id.clone())
        .unwrap_or_else(|| {
            projects
                .first()
                .map(|project| project.id.clone())
                .unwrap_or_else(|| INBOX_PROJECT_ID.to_owned())
        });
    Ok(BackupDocument {
        format_version: BACKUP_FORMAT_VERSION,
        source: BACKUP_SOURCE.to_owned(),
        created_at,
        project_folders: Vec::new(),
        saved_views: Vec::new(),
        projects,
        tasks,
        tags,
        task_tags: links,
        task_time,
        habits: Vec::new(),
        habit_entries: Vec::new(),
        day_reviews: Vec::new(),
        repeat_rules: Vec::new(),
        task_deadlines: Vec::new(),
        task_attachments: Vec::new(),
        idea_attachments: Vec::new(),
        idea_notes: Vec::new(),
        calendar_blocks: Vec::new(),
        state: BackupState {
            active_project_id,
            day_start: "00:00".to_owned(),
            today_order: None,
            idea_text: String::new(),
        },
    })
}

pub(crate) fn validate_backup(document: &BackupDocument) -> Result<(), String> {
    if document.format_version != BACKUP_FORMAT_VERSION {
        return Err(format!(
            "Versão de backup não suportada: {}.",
            document.format_version
        ));
    }
    if document.source != BACKUP_SOURCE {
        return Err("O ficheiro não é um backup do Forth.".to_owned());
    }
    if document.created_at <= 0 {
        return Err("Data do backup inválida.".to_owned());
    }
    if document.projects.is_empty() {
        return Err("O backup não tem projetos.".to_owned());
    }
    let mut view_ids = HashSet::new();
    for view in &document.saved_views {
        validate_saved_view(view)?;
        if !view_ids.insert(&view.id) {
            return Err("Vista repetida no backup.".to_owned());
        }
    }
    let mut folder_ids = HashSet::new();
    for folder in &document.project_folders {
        if folder.id.trim().is_empty() || folder.title.trim().is_empty() {
            return Err("Pasta inválida no backup.".to_owned());
        }
        if !folder_ids.insert(folder.id.clone()) {
            return Err(format!("Pasta repetida no backup: {}.", folder.id));
        }
    }
    let parents: HashMap<&str, Option<&str>> = document
        .project_folders
        .iter()
        .map(|folder| (folder.id.as_str(), folder.parent_id.as_deref()))
        .collect();
    for folder in &document.project_folders {
        if let Some(parent_id) = folder.parent_id.as_deref() {
            if !folder_ids.contains(parent_id) {
                return Err(format!(
                    "A pasta {} aponta para uma pasta inexistente.",
                    folder.id
                ));
            }
            let mut cursor = Some(parent_id);
            let mut steps = 0;
            while let Some(current) = cursor {
                steps += 1;
                if steps > folder_ids.len() {
                    return Err(format!("Ciclo de pastas no backup: {}.", folder.id));
                }
                cursor = parents.get(current).copied().flatten();
            }
        }
    }
    let mut project_ids = HashSet::new();
    for project in &document.projects {
        if project.id.trim().is_empty() || project.title.trim().is_empty() {
            return Err("Projeto inválido no backup.".to_owned());
        }
        if !project_ids.insert(project.id.clone()) {
            return Err(format!("Projeto repetido no backup: {}.", project.id));
        }
        if let Some(folder_id) = project.folder_id.as_deref() {
            if !folder_ids.contains(folder_id) {
                return Err(format!(
                    "O projeto {} aponta para uma pasta inexistente.",
                    project.id
                ));
            }
        }
        if project.id == INBOX_PROJECT_ID && (project.is_completed || project.is_archived) {
            return Err("A Inbox não pode estar concluída ou arquivada no backup.".into());
        }
        if project
            .color
            .as_deref()
            .is_some_and(|value| !valid_hex_color(value))
        {
            return Err("Cor de projeto inválida no backup.".into());
        }
    }
    if !project_ids.contains(INBOX_PROJECT_ID) {
        return Err("O backup não inclui a Inbox.".to_owned());
    }
    let mut task_ids = HashSet::new();
    for task in &document.tasks {
        if task.id.trim().is_empty() || task.title.trim().is_empty() {
            return Err("Tarefa inválida no backup.".to_owned());
        }
        if !task_ids.insert(task.id.clone()) {
            return Err(format!("Tarefa repetida no backup: {}.", task.id));
        }
        if !project_ids.contains(&task.project_id) {
            return Err(format!(
                "A tarefa {} aponta para um projeto inexistente.",
                task.id
            ));
        }
        if let Some(day) = &task.due_day {
            valid_day(day)?;
        }
        if let Some(day) = &task.archived_day {
            valid_day(day)?;
        }
        if task.time_spent < 0 {
            return Err("Tempo negativo numa tarefa do backup.".to_owned());
        }
        if task.time_estimate.is_some_and(|value| value < 0) {
            return Err("Estimativa negativa numa tarefa do backup.".to_owned());
        }
    }
    for task in &document.tasks {
        if let Some(parent_id) = &task.parent_id {
            if parent_id == &task.id {
                return Err("Uma tarefa não pode ser subtarefa de si própria.".to_owned());
            }
            let parent = document
                .tasks
                .iter()
                .find(|candidate| &candidate.id == parent_id)
                .ok_or_else(|| format!("A tarefa {} aponta para um pai inexistente.", task.id))?;
            if parent.parent_id.is_some() {
                return Err("Só é permitido um nível de subtarefas.".to_owned());
            }
            if parent.project_id != task.project_id {
                return Err("Uma subtarefa tem de pertencer ao projeto do pai.".to_owned());
            }
        }
    }
    let mut repeat_ids = HashSet::new();
    let mut repeat_task_ids = HashSet::new();
    for rule in &document.repeat_rules {
        validate_repeat_rule(rule)?;
        if !repeat_ids.insert(&rule.id) || !repeat_task_ids.insert(&rule.task_id) {
            return Err("Regra de repetição repetida no backup.".into());
        }
        let task = document
            .tasks
            .iter()
            .find(|task| task.id == rule.task_id)
            .ok_or("A repetição aponta para uma tarefa inexistente.")?;
        if task.parent_id.is_some() || (task.is_done && !rule.paused) {
            return Err("A repetição aponta para uma tarefa indisponível.".into());
        }
    }
    let mut deadline_ids = HashSet::new();
    for deadline in &document.task_deadlines {
        if !task_ids.contains(&deadline.task_id) || !deadline_ids.insert(&deadline.task_id) {
            return Err("Prazo inválido no backup.".into());
        }
        valid_day(&deadline.day)?;
    }
    let mut attachment_ids = HashSet::new();
    for attachment in &document.task_attachments {
        if attachment.id.is_empty()
            || !attachment_ids.insert(&attachment.id)
            || !task_ids.contains(&attachment.task_id)
            || attachment.name.trim().is_empty()
            || attachment.name.len() > 255
            || attachment.name.contains('/')
            || attachment.name.contains('\\')
            || attachment.bytes.is_empty()
            || attachment.bytes.len() > 5_000_000
        {
            return Err("Anexo inválido no backup.".into());
        }
    }
    if document.state.idea_text.len() > 1_000_000 {
        return Err("Texto de ideias inválido no backup.".into());
    }
    let mut calendar_block_ids = HashSet::new();
    for block in &document.calendar_blocks {
        if block.id.trim().is_empty()
            || !calendar_block_ids.insert(&block.id)
            || block.source.trim().is_empty()
        {
            return Err("Bloco do horário inválido no backup.".into());
        }
        validate_calendar_block(
            &block.title,
            block.day.as_deref(),
            block.weekday,
            block.start_minute,
            block.end_minute,
        )?;
    }
    let mut idea_note_ids = HashSet::new();
    for note in &document.idea_notes {
        if note.id.is_empty()
            || !idea_note_ids.insert(&note.id)
            || note.title.trim().is_empty()
            || note.title.chars().count() > 140
            || note.body.len() > 1_000_000
            || note.created <= 0
            || note.updated <= 0
        {
            return Err("Nota de ideias inválida no backup.".into());
        }
    }
    let mut idea_attachment_ids = HashSet::new();
    for attachment in &document.idea_attachments {
        if attachment.id.is_empty()
            || !idea_attachment_ids.insert(&attachment.id)
            || attachment
                .note_id
                .as_ref()
                .is_some_and(|id| !idea_note_ids.contains(id))
            || attachment.name.trim().is_empty()
            || attachment.name.len() > 255
            || attachment.name.contains('/')
            || attachment.name.contains('\\')
            || attachment.bytes.is_empty()
            || attachment.bytes.len() > 5_000_000
        {
            return Err("Anexo de ideias inválido no backup.".into());
        }
    }
    let mut tag_ids = HashSet::new();
    for tag in &document.tags {
        if tag.id.trim().is_empty() || tag.title.trim().is_empty() {
            return Err("Etiqueta inválida no backup.".to_owned());
        }
        if !tag_ids.insert(tag.id.clone()) {
            return Err(format!("Etiqueta repetida no backup: {}.", tag.id));
        }
    }
    let mut links = HashSet::new();
    for link in &document.task_tags {
        if !task_ids.contains(&link.task_id) || !tag_ids.contains(&link.tag_id) {
            return Err("O backup tem uma associação de etiqueta inválida.".to_owned());
        }
        if !links.insert((link.task_id.clone(), link.tag_id.clone())) {
            return Err("O backup tem associações de etiqueta repetidas.".to_owned());
        }
    }
    let mut time_keys = HashSet::new();
    for entry in &document.task_time {
        if !task_ids.contains(&entry.task_id) {
            return Err("O backup tem tempo associado a uma tarefa inexistente.".to_owned());
        }
        valid_day(&entry.day)?;
        if entry.ms < 0 {
            return Err("Tempo negativo no registo diário do backup.".to_owned());
        }
        if !time_keys.insert((entry.task_id.clone(), entry.day.clone())) {
            return Err("O backup tem registos de tempo repetidos.".to_owned());
        }
    }
    let mut habit_ids = HashSet::new();
    for habit in &document.habits {
        if habit.id.trim().is_empty()
            || habit.title.trim().is_empty()
            || !(1..=9999).contains(&habit.goal)
            || habit.weekdays.is_empty()
            || habit.weekdays.iter().any(|day| *day > 6)
            || !habit_ids.insert(&habit.id)
        {
            return Err("Hábito inválido no backup.".into());
        }
    }
    let mut habit_days = HashSet::new();
    for entry in &document.habit_entries {
        valid_day(&entry.day)?;
        if !habit_ids.contains(&entry.habit_id)
            || entry.value < 0
            || !habit_days.insert((&entry.habit_id, &entry.day))
        {
            return Err("Registo de hábito inválido no backup.".into());
        }
    }
    let mut review_days = HashSet::new();
    for review in &document.day_reviews {
        valid_day(&review.day)?;
        if !review_days.insert(&review.day)
            || review.impact.is_some_and(|value| !(1..=5).contains(&value))
            || review.energy.is_some_and(|value| !(1..=5).contains(&value))
            || review.reflection.chars().count() > 10_000
            || review
                .next_day_capacity_min
                .is_some_and(|value| !(0..=1440).contains(&value))
        {
            return Err("Revisão do dia inválida no backup.".into());
        }
    }
    if document.state.active_project_id != TODAY_CONTEXT_ID
        && !project_ids.contains(&document.state.active_project_id)
    {
        return Err("O contexto ativo do backup não existe.".to_owned());
    }
    valid_hh_mm(&document.state.day_start)?;
    Ok(())
}

pub(crate) fn write_backup_document(
    connection: &Connection,
    document: &BackupDocument,
) -> Result<(), String> {
    connection
        .execute_batch(
            "DELETE FROM calendar_blocks;
             DELETE FROM idea_attachments;
             DELETE FROM idea_notes;
             DELETE FROM repeat_rules;
             DELETE FROM task_attachments;
             DELETE FROM task_deadlines;
             DELETE FROM habit_entries;
             DELETE FROM habits;
             DELETE FROM day_reviews;
             DELETE FROM task_time;
             DELETE FROM task_tags;
             DELETE FROM tasks;
             DELETE FROM tags;
             DELETE FROM saved_views;
             DELETE FROM projects;
             DELETE FROM project_folders;
             DELETE FROM app_state;",
        )
        .map_err(|error| error.to_string())?;
    for view in &document.saved_views {
        let json = serde_json::to_string(&view.sections).map_err(|error| error.to_string())?;
        connection.execute(
            "INSERT INTO saved_views (id, title, layout, cols, order_key, sections_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![view.id, view.title, view.layout, view.cols, view.order_key, json],
        ).map_err(|error| error.to_string())?;
    }
    for folder in &document.project_folders {
        connection
            .execute(
                "INSERT INTO project_folders (id, title, order_key, parent_id)
                 VALUES (?1, ?2, ?3, NULL)",
                params![folder.id, folder.title, folder.order_key],
            )
            .map_err(|error| error.to_string())?;
    }
    for folder in &document.project_folders {
        connection
            .execute(
                "UPDATE project_folders SET parent_id = ?1 WHERE id = ?2",
                params![folder.parent_id, folder.id],
            )
            .map_err(|error| error.to_string())?;
    }
    for project in &document.projects {
        connection
            .execute(
                "INSERT INTO projects (id, title, order_key, is_enable_backlog,
                    is_hidden_from_menu, folder_id, is_completed, is_archived, completed_at, icon, color, notes)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![
                    project.id,
                    project.title,
                    project.order_key,
                    project.is_enable_backlog,
                    project.is_hidden_from_menu,
                    project.folder_id,
                    project.is_completed,
                    project.is_archived,
                    project.completed_at,
                    project.icon,
                    project.color,
                    project.notes
                ],
            )
            .map_err(|error| error.to_string())?;
    }
    for habit in &document.habits {
        connection.execute("INSERT INTO habits (id, title, icon, goal, enabled, weekdays_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![habit.id, habit.title, habit.icon, habit.goal, habit.enabled, serde_json::to_string(&habit.weekdays).map_err(|error| error.to_string())?]).map_err(|error| error.to_string())?;
    }
    for entry in &document.habit_entries {
        connection
            .execute(
                "INSERT INTO habit_entries (habit_id, day, value) VALUES (?1, ?2, ?3)",
                params![entry.habit_id, entry.day, entry.value],
            )
            .map_err(|error| error.to_string())?;
    }
    for review in &document.day_reviews {
        connection.execute("INSERT INTO day_reviews (day, impact, energy, reflection, next_day_capacity_min, finished_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![review.day, review.impact, review.energy, review.reflection, review.next_day_capacity_min, review.finished_at]).map_err(|error| error.to_string())?;
    }
    let mut ordered: Vec<&BackupTask> = document.tasks.iter().collect();
    ordered.sort_by_key(|task| task.parent_id.is_some());
    for task in ordered {
        connection
            .execute(
                "INSERT INTO tasks (id, title, created, is_done, done_on, deleted_at,
                    delete_group, order_key, project_id, parent_id, is_backlog, due_day,
                    due_with_time, notes, time_spent, time_estimate, archived_day)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
                params![
                    task.id,
                    task.title,
                    task.created,
                    task.is_done,
                    task.done_on,
                    task.deleted_at,
                    task.delete_group,
                    task.order_key,
                    task.project_id,
                    task.parent_id,
                    task.is_backlog,
                    task.due_day,
                    task.due_with_time,
                    task.notes,
                    task.time_spent,
                    task.time_estimate,
                    task.archived_day
                ],
            )
            .map_err(|error| error.to_string())?;
    }
    for deadline in &document.task_deadlines {
        connection
            .execute(
                "INSERT INTO task_deadlines (task_id, day) VALUES (?1, ?2)",
                params![deadline.task_id, deadline.day],
            )
            .map_err(|error| error.to_string())?;
    }
    for attachment in &document.task_attachments {
        connection.execute("INSERT INTO task_attachments (id, task_id, name, mime_type, bytes, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)", params![attachment.id, attachment.task_id, attachment.name, attachment.mime_type, attachment.bytes, attachment.created]).map_err(|error| error.to_string())?;
    }
    for note in &document.idea_notes {
        connection.execute("INSERT INTO idea_notes (id, title, body, created, updated) VALUES (?1, ?2, ?3, ?4, ?5)", params![note.id, note.title, note.body, note.created, note.updated]).map_err(|error| error.to_string())?;
    }
    for block in &document.calendar_blocks {
        connection.execute("INSERT INTO calendar_blocks (id, title, day, weekday, start_minute, end_minute, source, external_uid) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![block.id, block.title, block.day, block.weekday, block.start_minute, block.end_minute, block.source, block.external_uid]).map_err(|error| error.to_string())?;
    }
    let legacy_note_id = if document.idea_notes.is_empty()
        && (!document.state.idea_text.is_empty()
            || document
                .idea_attachments
                .iter()
                .any(|attachment| attachment.note_id.is_none()))
    {
        let id = Uuid::now_v7().to_string();
        connection.execute("INSERT INTO idea_notes (id, title, body, created, updated) VALUES (?1, 'Primeira ideia', ?2, ?3, ?3)", params![id, document.state.idea_text, document.created_at]).map_err(|error| error.to_string())?;
        Some(id)
    } else {
        None
    };
    for attachment in &document.idea_attachments {
        let note_id = attachment.note_id.as_ref().or(legacy_note_id.as_ref());
        connection.execute("INSERT INTO idea_attachments (id, note_id, name, mime_type, bytes, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)", params![attachment.id, note_id, attachment.name, attachment.mime_type, attachment.bytes, attachment.created]).map_err(|error| error.to_string())?;
    }
    for rule in &document.repeat_rules {
        let payload = serde_json::to_string(rule).map_err(|error| error.to_string())?;
        connection
            .execute(
                "INSERT INTO repeat_rules (id, task_id, payload) VALUES (?1, ?2, ?3)",
                params![rule.id, rule.task_id, payload],
            )
            .map_err(|error| error.to_string())?;
    }
    for tag in &document.tags {
        connection
            .execute(
                "INSERT INTO tags (id, title, created) VALUES (?1, ?2, ?3)",
                params![tag.id, tag.title, tag.created],
            )
            .map_err(|error| error.to_string())?;
    }
    for link in &document.task_tags {
        connection
            .execute(
                "INSERT INTO task_tags (task_id, tag_id) VALUES (?1, ?2)",
                params![link.task_id, link.tag_id],
            )
            .map_err(|error| error.to_string())?;
    }
    for entry in &document.task_time {
        connection
            .execute(
                "INSERT INTO task_time (task_id, day, ms) VALUES (?1, ?2, ?3)",
                params![entry.task_id, entry.day, entry.ms],
            )
            .map_err(|error| error.to_string())?;
    }
    for (key, value) in [
        (
            "active_project_id",
            document.state.active_project_id.clone(),
        ),
        ("day_start", document.state.day_start.clone()),
        ("idea_text", document.state.idea_text.clone()),
    ] {
        connection
            .execute(
                "INSERT INTO app_state (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )
            .map_err(|error| error.to_string())?;
    }
    if let Some(order) = &document.state.today_order {
        connection
            .execute(
                "INSERT INTO app_state (key, value) VALUES ('today_order', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [order],
            )
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct SpCollection<T> {
    pub(crate) ids: Vec<String>,
    pub(crate) entities: HashMap<String, T>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpProject {
    pub(crate) id: String,
    #[serde(default)]
    pub(crate) title: String,
    #[serde(default)]
    pub(crate) task_ids: Vec<String>,
    #[serde(default)]
    pub(crate) backlog_task_ids: Vec<String>,
    #[serde(default)]
    pub(crate) is_archived: bool,
    #[serde(default)]
    pub(crate) is_hidden_from_menu: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpTask {
    pub(crate) id: String,
    #[serde(default)]
    pub(crate) title: String,
    #[serde(default)]
    pub(crate) created: Option<i64>,
    #[serde(default)]
    pub(crate) is_done: bool,
    #[serde(default)]
    pub(crate) done_on: Option<i64>,
    #[serde(default)]
    pub(crate) project_id: Option<String>,
    #[serde(default)]
    pub(crate) parent_id: Option<String>,
    #[serde(default)]
    pub(crate) sub_task_ids: Vec<String>,
    #[serde(default)]
    pub(crate) tag_ids: Vec<String>,
    #[serde(default)]
    pub(crate) notes: Option<String>,
    #[serde(default)]
    pub(crate) due_day: Option<String>,
    #[serde(default)]
    pub(crate) due_with_time: Option<i64>,
    #[serde(default)]
    pub(crate) time_spent_on_day: HashMap<String, i64>,
    #[serde(default)]
    pub(crate) time_spent: i64,
    #[serde(default)]
    pub(crate) time_estimate: Option<i64>,
    #[serde(default)]
    pub(crate) is_deleted: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpTag {
    #[serde(default)]
    pub(crate) title: String,
    #[serde(default)]
    pub(crate) created: Option<i64>,
    #[serde(default)]
    pub(crate) task_ids: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct SpData {
    pub(crate) project: Option<SpCollection<SpProject>>,
    pub(crate) task: Option<SpCollection<SpTask>>,
    pub(crate) tag: Option<SpCollection<SpTag>>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct SpBackup {
    pub(crate) data: Option<SpData>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupProject {
    pub(crate) id: String,
    pub(crate) title: String,
    pub(crate) order_key: i64,
    #[serde(default)]
    pub(crate) is_enable_backlog: bool,
    #[serde(default)]
    pub(crate) is_hidden_from_menu: bool,
    #[serde(default)]
    pub(crate) folder_id: Option<String>,
    #[serde(default)]
    pub(crate) is_completed: bool,
    #[serde(default)]
    pub(crate) is_archived: bool,
    #[serde(default)]
    pub(crate) completed_at: Option<i64>,
    #[serde(default)]
    pub(crate) icon: Option<String>,
    #[serde(default)]
    pub(crate) color: Option<String>,
    #[serde(default)]
    pub(crate) notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupProjectFolder {
    pub(crate) id: String,
    pub(crate) title: String,
    pub(crate) order_key: i64,
    pub(crate) parent_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupTask {
    pub(crate) id: String,
    pub(crate) title: String,
    pub(crate) created: i64,
    pub(crate) is_done: bool,
    pub(crate) done_on: Option<i64>,
    pub(crate) deleted_at: Option<i64>,
    #[serde(default)]
    pub(crate) archived_day: Option<String>,
    pub(crate) delete_group: Option<String>,
    pub(crate) order_key: i64,
    pub(crate) project_id: String,
    pub(crate) parent_id: Option<String>,
    pub(crate) is_backlog: bool,
    pub(crate) due_day: Option<String>,
    pub(crate) due_with_time: Option<i64>,
    pub(crate) notes: String,
    pub(crate) time_spent: i64,
    #[serde(default)]
    pub(crate) time_estimate: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupTag {
    pub(crate) id: String,
    pub(crate) title: String,
    pub(crate) created: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupTaskTag {
    pub(crate) task_id: String,
    pub(crate) tag_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupTaskTime {
    pub(crate) task_id: String,
    pub(crate) day: String,
    pub(crate) ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupState {
    pub(crate) active_project_id: String,
    pub(crate) day_start: String,
    pub(crate) today_order: Option<String>,
    #[serde(default)]
    pub(crate) idea_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BackupDocument {
    pub(crate) format_version: u32,
    pub(crate) source: String,
    pub(crate) created_at: i64,
    #[serde(default)]
    pub(crate) project_folders: Vec<BackupProjectFolder>,
    #[serde(default)]
    pub(crate) saved_views: Vec<SavedView>,
    pub(crate) projects: Vec<BackupProject>,
    pub(crate) tasks: Vec<BackupTask>,
    pub(crate) tags: Vec<BackupTag>,
    pub(crate) task_tags: Vec<BackupTaskTag>,
    pub(crate) task_time: Vec<BackupTaskTime>,
    #[serde(default)]
    pub(crate) habits: Vec<Habit>,
    #[serde(default)]
    pub(crate) habit_entries: Vec<HabitEntry>,
    #[serde(default)]
    pub(crate) day_reviews: Vec<DayReview>,
    #[serde(default)]
    pub(crate) repeat_rules: Vec<RepeatRule>,
    #[serde(default)]
    pub(crate) task_deadlines: Vec<TaskDeadline>,
    #[serde(default)]
    pub(crate) task_attachments: Vec<TaskAttachment>,
    #[serde(default)]
    pub(crate) idea_attachments: Vec<IdeaAttachment>,
    #[serde(default)]
    pub(crate) idea_notes: Vec<IdeaNote>,
    #[serde(default)]
    pub(crate) calendar_blocks: Vec<CalendarBlock>,
    pub(crate) state: BackupState,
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
    fn older_forth_backup_without_repeat_and_archive_fields_still_loads() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Antiga").unwrap();
        let document = read_backup_document(&store.connect().unwrap()).unwrap();
        let mut json = serde_json::to_value(document).unwrap();
        json.as_object_mut().unwrap().remove("repeatRules");
        for item in json["tasks"].as_array_mut().unwrap() {
            item.as_object_mut().unwrap().remove("archivedDay");
        }
        let old: crate::store::backup::BackupDocument = serde_json::from_value(json).unwrap();
        validate_backup(&old).unwrap();
        assert!(old.repeat_rules.is_empty());
        assert_eq!(
            old.tasks
                .iter()
                .find(|item| item.id == task.id)
                .unwrap()
                .archived_day,
            None
        );
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn backup_round_trips_without_duplicating_and_restores_context() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Casa").unwrap();
        let inbox_task = store.create("Inbox task").unwrap();
        let home_task = store.create_in_project("Home task", &project.id).unwrap();
        let child = store.create_subtask(&home_task.id, "Home child").unwrap();
        let tag = store.create_tag("Semana").unwrap();
        store
            .set_task_tags(&inbox_task.id, std::slice::from_ref(&tag.id))
            .unwrap();
        store.set_task_notes(&inbox_task.id, "Notas").unwrap();
        let timer = store.start_timer(&inbox_task.id, "2026-12-10").unwrap();
        let backdated = serde_json::json!({
            "taskId": inbox_task.id,
            "startedAt": timer.started_at - 3_000,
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
        store.stop_timer("2026-12-10", None).unwrap();
        store.delete(&child.id).unwrap();
        store.set_active_project_id(&project.id).unwrap();
        store.set_day_start("04:30").unwrap();
        store.set_project_hidden(&project.id, true).unwrap();
        let folder = store.create_project_folder("Casa", None).unwrap();
        store
            .set_project_folder(&project.id, Some(&folder.id))
            .unwrap();
        let before_tasks = store.list_for_project(INBOX_PROJECT_ID).unwrap();
        let before_home = store.list_for_project(&project.id).unwrap();
        let before_tags = store.list_tags().unwrap();
        let before_worklog = store.worklog_for_day("2026-12-10").unwrap();

        let summary = store.export_backup().unwrap();
        assert_eq!(summary.tasks, 3);
        assert_eq!(summary.projects, 2);
        assert_eq!(summary.tags, 1);
        assert!(summary.name.ends_with(".json"));
        let backups = store.list_backups().unwrap();
        assert!(backups.iter().any(|backup| backup.name == summary.name));
        assert!(backups[0].size > 0);

        store.create_in_project("Extra", &project.id).unwrap();
        store.rename_project(&project.id, "Renomeado").unwrap();
        store.delete(&inbox_task.id).unwrap();
        assert_eq!(store.list_for_project(INBOX_PROJECT_ID).unwrap().len(), 0);

        let imported = store.import_backup(&summary.name).unwrap();
        assert_eq!(imported.tasks, 3);
        assert_eq!(imported.projects, 2);
        assert!(imported.safety_copy.is_some());
        assert_eq!(
            store.list_for_project(INBOX_PROJECT_ID).unwrap(),
            before_tasks
        );
        assert_eq!(store.list_for_project(&project.id).unwrap(), before_home);
        assert_eq!(store.list_tags().unwrap(), before_tags);
        assert_eq!(store.worklog_for_day("2026-12-10").unwrap(), before_worklog);
        assert_eq!(store.active_project_id().unwrap(), project.id);
        assert_eq!(store.day_start().unwrap(), "04:30");
        assert!(
            store
                .list_projects()
                .unwrap()
                .into_iter()
                .find(|item| item.id == project.id)
                .unwrap()
                .is_hidden_from_menu
        );
        assert_eq!(store.list_project_folders().unwrap(), vec![folder]);

        let again = store.import_backup(&summary.name).unwrap();
        assert_eq!(again.tasks, 3);
        // A subtarefa eliminada faz parte do backup, mas não da lista ativa.
        assert_eq!(store.list().unwrap().len(), 2);
        assert!(store.import_backup("missing.json").is_err());
        assert!(store.import_backup("../tasks.sqlite3").is_err());
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn super_productivity_backup_imports_projects_tasks_tags_and_time() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        store.create("Nativa").unwrap();
        let backup = serde_json::json!({
            "timestamp": 1733000000000_i64,
            "crossModelVersion": 4.5,
            "data": {
                "project": {
                    "ids": ["INBOX_PROJECT", "P_CASA", "P_ARQUIVO"],
                    "entities": {
                        "INBOX_PROJECT": {
                            "id": "INBOX_PROJECT",
                            "title": "Inbox",
                            "taskIds": ["t-root", "t-tagged"],
                            "backlogTaskIds": []
                        },
                        "P_CASA": {
                            "id": "P_CASA",
                            "title": "Casa",
                            "taskIds": ["t-home"],
                            "backlogTaskIds": ["t-home"]
                        },
                        "P_ARQUIVO": {
                            "id": "P_ARQUIVO",
                            "title": "Arquivo",
                            "taskIds": [],
                            "backlogTaskIds": [],
                            "isArchived": true
                        }
                    }
                },
                "tag": {
                    "ids": ["TODAY", "T_SEMANA"],
                    "entities": {
                        "TODAY": {"id": "TODAY", "title": "Today", "taskIds": []},
                        "T_SEMANA": {"id": "T_SEMANA", "title": "Semana", "taskIds": ["t-tagged"]}
                    }
                },
                "task": {
                    "ids": ["t-root", "t-sub", "t-tagged", "t-home", "t-deleted"],
                    "entities": {
                        "t-root": {
                            "id": "t-root", "title": "Raiz", "projectId": "INBOX_PROJECT",
                            "subTaskIds": ["t-sub"], "tagIds": [], "isDone": false,
                            "created": 1000, "notes": "",
                            "dueDay": "2026-12-11"
                        },
                        "t-sub": {
                            "id": "t-sub", "title": "Subtarefa", "projectId": "INBOX_PROJECT",
                            "parentId": "t-root", "subTaskIds": [], "tagIds": [], "isDone": false,
                            "created": 1001
                        },
                        "t-tagged": {
                            "id": "t-tagged", "title": "Com etiqueta", "projectId": "INBOX_PROJECT",
                            "subTaskIds": [], "tagIds": ["T_SEMANA"], "isDone": false,
                            "created": 1002,
                            "timeSpentOnDay": {"2026-12-10": 90_000},
                            "timeEstimate": 1_800_000,
                            "notes": "Notas da origem"
                        },
                        "t-home": {
                            "id": "t-home", "title": "Backlog casa", "projectId": "P_CASA",
                            "subTaskIds": [], "tagIds": [], "isDone": false, "created": 1003
                        },
                        "t-deleted": {
                            "id": "t-deleted", "title": "Eliminada", "projectId": "INBOX_PROJECT",
                            "subTaskIds": [], "tagIds": [], "isDone": false, "created": 1004,
                            "isDeleted": 2000
                        }
                    }
                },
                "globalConfig": {"misc": {}},
                "archiveYoung": {"task": {"ids": [], "entities": {}}}
            }
        })
        .to_string();
        let directory = store.backups_dir();
        std::fs::create_dir_all(&directory).unwrap();
        std::fs::write(directory.join("sp.json"), &backup).unwrap();

        let summary = store.import_super_productivity_backup("sp.json").unwrap();
        assert_eq!(summary.projects, 2);
        assert_eq!(summary.tasks, 4);
        assert_eq!(summary.tags, 1);
        assert!(summary.safety_copy.is_some());
        assert!(summary.skipped.iter().any(|name| name == "globalConfig"));
        assert!(summary.skipped.iter().any(|name| name == "archiveYoung"));

        let inbox = store.list_for_project(INBOX_PROJECT_ID).unwrap();
        let root = inbox.iter().find(|task| task.id == "t-root").unwrap();
        assert_eq!(root.due_day.as_deref(), Some("2026-12-11"));
        let subtask = inbox.iter().find(|task| task.id == "t-sub").unwrap();
        assert_eq!(subtask.parent_id.as_deref(), Some("t-root"));
        let tagged = inbox.iter().find(|task| task.id == "t-tagged").unwrap();
        assert_eq!(tagged.tags.len(), 1);
        assert_eq!(tagged.tags[0].title, "Semana");
        assert_eq!(tagged.notes, "Notas da origem");
        assert_eq!(tagged.time_spent, 90_000);
        assert_eq!(tagged.time_estimate, Some(1_800_000));
        assert_eq!(store.time_for_day("2026-12-10").unwrap()[0].ms, 90_000);
        assert!(inbox.iter().all(|task| task.id != "t-deleted"));

        let casa = store.list_for_project("P_CASA").unwrap();
        assert_eq!(casa.len(), 1);
        assert!(casa[0].is_backlog);
        assert_eq!(
            store.list_tags().unwrap()[0].title,
            "Semana",
            "a etiqueta virtual TODAY não é importada"
        );

        let again = store.import_super_productivity_backup("sp.json").unwrap();
        assert_eq!(again.tasks, 4);
        assert_eq!(store.list().unwrap().len(), 4);
        assert!(store
            .import_super_productivity_backup("../tasks.sqlite3")
            .is_err());
        std::fs::write(directory.join("not-sp.json"), "{\"data\": {}}").unwrap();
        assert!(store
            .import_super_productivity_backup("not-sp.json")
            .is_err());
        assert_eq!(store.list().unwrap().len(), 4);
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn backup_import_rejects_invalid_documents_and_keeps_data() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Intacta").unwrap();
        let summary = store.export_backup().unwrap();
        let directory = store.backups_dir();
        let original = std::fs::read_to_string(directory.join(&summary.name)).unwrap();
        let tampered_name = "tampered.json".to_owned();
        std::fs::write(
            directory.join(&tampered_name),
            original.replace("\"formatVersion\": 1", "\"formatVersion\": 99"),
        )
        .unwrap();
        assert!(store.import_backup(&tampered_name).is_err());
        std::fs::write(
            directory.join("sem-inbox.json"),
            original.replace("INBOX_PROJECT", "OUTRA"),
        )
        .unwrap();
        assert!(store.import_backup("sem-inbox.json").is_err());
        std::fs::write(directory.join("lixo.json"), "{ não é json }").unwrap();
        assert!(store.import_backup("lixo.json").is_err());
        assert_eq!(store.list().unwrap().len(), 1);
        assert_eq!(store.list().unwrap()[0].id, task.id);
        drop(store);
        cleanup(&path);
    }
}
