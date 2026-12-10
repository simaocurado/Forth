use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use uuid::Uuid;

pub const INBOX_PROJECT_ID: &str = "INBOX_PROJECT";
pub const BACKUP_FORMAT_VERSION: u32 = 1;
pub const BACKUP_SOURCE: &str = "forth";
pub const TODAY_CONTEXT_ID: &str = "TODAY";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub title: String,
    pub is_enable_backlog: bool,
    pub is_hidden_from_menu: bool,
    pub folder_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFolder {
    pub id: String,
    pub title: String,
    pub order_key: i64,
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub title: String,
    pub created: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorklogEntry {
    pub task_id: String,
    pub title: String,
    pub project_title: String,
    pub ms: i64,
    pub is_deleted: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskTimeEntry {
    pub task_id: String,
    pub ms: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub name: String,
    pub created_at: i64,
    pub tasks: usize,
    pub projects: usize,
    pub tags: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupFile {
    pub name: String,
    pub created_at: i64,
    pub size: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub tasks: usize,
    pub projects: usize,
    pub tags: usize,
    pub safety_copy: Option<String>,
    #[serde(default)]
    pub skipped: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct SpCollection<T> {
    ids: Vec<String>,
    entities: HashMap<String, T>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SpProject {
    id: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    task_ids: Vec<String>,
    #[serde(default)]
    backlog_task_ids: Vec<String>,
    #[serde(default)]
    is_archived: bool,
    #[serde(default)]
    is_hidden_from_menu: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SpTask {
    id: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    created: Option<i64>,
    #[serde(default)]
    is_done: bool,
    #[serde(default)]
    done_on: Option<i64>,
    #[serde(default)]
    project_id: Option<String>,
    #[serde(default)]
    parent_id: Option<String>,
    #[serde(default)]
    sub_task_ids: Vec<String>,
    #[serde(default)]
    tag_ids: Vec<String>,
    #[serde(default)]
    notes: Option<String>,
    #[serde(default)]
    due_day: Option<String>,
    #[serde(default)]
    due_with_time: Option<i64>,
    #[serde(default)]
    time_spent_on_day: HashMap<String, i64>,
    #[serde(default)]
    time_spent: i64,
    #[serde(default)]
    time_estimate: Option<i64>,
    #[serde(default)]
    is_deleted: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SpTag {
    #[serde(default)]
    title: String,
    #[serde(default)]
    created: Option<i64>,
    #[serde(default)]
    task_ids: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct SpData {
    project: Option<SpCollection<SpProject>>,
    task: Option<SpCollection<SpTask>>,
    tag: Option<SpCollection<SpTag>>,
}

#[derive(Debug, Clone, Deserialize)]
struct SpBackup {
    data: Option<SpData>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupProject {
    id: String,
    title: String,
    order_key: i64,
    #[serde(default)]
    is_enable_backlog: bool,
    #[serde(default)]
    is_hidden_from_menu: bool,
    #[serde(default)]
    folder_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupProjectFolder {
    id: String,
    title: String,
    order_key: i64,
    parent_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupTask {
    id: String,
    title: String,
    created: i64,
    is_done: bool,
    done_on: Option<i64>,
    deleted_at: Option<i64>,
    delete_group: Option<String>,
    order_key: i64,
    project_id: String,
    parent_id: Option<String>,
    is_backlog: bool,
    due_day: Option<String>,
    due_with_time: Option<i64>,
    notes: String,
    time_spent: i64,
    #[serde(default)]
    time_estimate: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupTag {
    id: String,
    title: String,
    created: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupTaskTag {
    task_id: String,
    tag_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupTaskTime {
    task_id: String,
    day: String,
    ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupState {
    active_project_id: String,
    day_start: String,
    today_order: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupDocument {
    format_version: u32,
    source: String,
    created_at: i64,
    #[serde(default)]
    project_folders: Vec<BackupProjectFolder>,
    projects: Vec<BackupProject>,
    tasks: Vec<BackupTask>,
    tags: Vec<BackupTag>,
    task_tags: Vec<BackupTaskTag>,
    task_time: Vec<BackupTaskTime>,
    state: BackupState,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Timer {
    pub task_id: String,
    pub started_at: i64,
    #[serde(default)]
    pub start_day: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub created: i64,
    pub is_done: bool,
    pub done_on: Option<i64>,
    pub project_id: String,
    pub parent_id: Option<String>,
    pub is_backlog: bool,
    pub due_day: Option<String>,
    pub due_with_time: Option<i64>,
    pub notes: String,
    pub time_spent: i64,
    pub time_estimate: Option<i64>,
    pub tags: Vec<Tag>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskSearchResult {
    pub id: String,
    pub title: String,
    pub project_id: String,
    pub project_title: String,
    pub parent_title: Option<String>,
    pub is_done: bool,
    pub is_backlog: bool,
    pub matched_in_notes: bool,
    pub matched_in_tag: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskSearchResponse {
    pub projects: Vec<Project>,
    pub results: Vec<TaskSearchResult>,
    pub deleted_results: Vec<TaskSearchResult>,
    pub has_hidden_completed: bool,
}

#[derive(Serialize, Deserialize)]
struct TodayOrder {
    day: String,
    ids: Vec<String>,
}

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

        Ok(store)
    }

    fn connect(&self) -> rusqlite::Result<Connection> {
        let connection = Connection::open(&self.path)?;
        connection.busy_timeout(Duration::from_secs(5))?;
        connection.pragma_update(None, "foreign_keys", "ON")?;
        Ok(connection)
    }

    #[cfg(test)]
    pub fn list(&self) -> rusqlite::Result<Vec<Task>> {
        let connection = self.connect()?;
        let mut statement = connection.prepare(
            "SELECT id, title, created, is_done, done_on, project_id, parent_id, is_backlog, due_day, due_with_time, notes, time_spent, time_estimate FROM tasks
             WHERE deleted_at IS NULL ORDER BY order_key DESC",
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
             WHERE project_id = ?1 AND deleted_at IS NULL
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
                 WHERE link.tag_id = ?1 AND task.deleted_at IS NULL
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

    pub fn search_tasks(
        &self,
        query: &str,
        include_completed: bool,
    ) -> Result<TaskSearchResponse, String> {
        let query = query.trim();
        if query.chars().count() > 200 {
            return Err("A pesquisa deve ter até 200 caracteres.".to_owned());
        }
        if query.is_empty() {
            return Ok(TaskSearchResponse {
                projects: Vec::new(),
                results: Vec::new(),
                deleted_results: Vec::new(),
                has_hidden_completed: false,
            });
        }
        let needle = query.to_lowercase();
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut project_statement = connection
            .prepare(
                "SELECT id, title, is_enable_backlog, is_hidden_from_menu, folder_id FROM projects ORDER BY order_key ASC, id ASC",
            )
            .map_err(|error| error.to_string())?;
        let project_rows = project_statement
            .query_map([], |row| {
                Ok(Project {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    is_enable_backlog: row.get(2)?,
                    is_hidden_from_menu: row.get(3)?,
                    folder_id: row.get(4)?,
                })
            })
            .map_err(|error| error.to_string())?;
        let projects = project_rows
            .filter_map(|row| match row {
                Ok(project) if project.title.to_lowercase().contains(&needle) => Some(Ok(project)),
                Ok(_) => None,
                Err(error) => Some(Err(error.to_string())),
            })
            .take(50)
            .collect::<Result<Vec<_>, _>>()?;
        let mut statement = connection
            .prepare(
                "SELECT task.id, task.title, task.project_id, project.title, parent.title,
                    task.is_done, task.is_backlog, task.notes
             FROM tasks task
             JOIN projects project ON project.id = task.project_id
             LEFT JOIN tasks parent ON parent.id = task.parent_id
             WHERE task.deleted_at IS NULL
             ORDER BY task.is_done ASC, task.created DESC, task.id ASC",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok((
                    TaskSearchResult {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        project_id: row.get(2)?,
                        project_title: row.get(3)?,
                        parent_title: row.get(4)?,
                        is_done: row.get(5)?,
                        is_backlog: row.get(6)?,
                        matched_in_notes: false,
                        matched_in_tag: false,
                    },
                    row.get::<_, String>(7)?,
                ))
            })
            .map_err(|error| error.to_string())?;
        let mut task_tag_titles: HashMap<String, Vec<String>> = HashMap::new();
        {
            let mut tag_statement = connection
                .prepare(
                    "SELECT link.task_id, tag.title
                     FROM task_tags link
                     JOIN tags tag ON tag.id = link.tag_id",
                )
                .map_err(|error| error.to_string())?;
            let tag_rows = tag_statement
                .query_map([], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                })
                .map_err(|error| error.to_string())?;
            for row in tag_rows {
                let (task_id, title) = row.map_err(|error| error.to_string())?;
                task_tag_titles
                    .entry(task_id)
                    .or_default()
                    .push(title.to_lowercase());
            }
        }
        let mut results = Vec::new();
        let mut has_hidden_completed = false;
        for item in rows {
            let (mut item, notes) = item.map_err(|error| error.to_string())?;
            let title_matches = item.title.to_lowercase().contains(&needle);
            let notes_match = notes.to_lowercase().contains(&needle);
            let tag_matches = task_tag_titles
                .get(&item.id)
                .map(|titles| titles.iter().any(|title| title.contains(&needle)))
                .unwrap_or(false);
            if !title_matches && !notes_match && !tag_matches {
                continue;
            }
            item.matched_in_notes = !title_matches && !tag_matches && notes_match;
            item.matched_in_tag = !title_matches && tag_matches;
            if item.is_done && !include_completed {
                has_hidden_completed = true;
            } else if projects.len() + results.len() < 50 {
                results.push(item);
            }
        }
        let mut matching_deleted_parents = HashSet::new();
        let mut deleted_child_statement = connection
            .prepare(
                "SELECT child.parent_id, child.title, child.notes FROM tasks child
                 JOIN tasks parent ON parent.id = child.parent_id
                 WHERE child.deleted_at IS NOT NULL AND parent.deleted_at IS NOT NULL
                   AND child.delete_group = parent.delete_group",
            )
            .map_err(|error| error.to_string())?;
        let deleted_children = deleted_child_statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })
            .map_err(|error| error.to_string())?;
        for row in deleted_children {
            let (parent_id, title, notes) = row.map_err(|error| error.to_string())?;
            if title.to_lowercase().contains(&needle) || notes.to_lowercase().contains(&needle) {
                matching_deleted_parents.insert(parent_id);
            }
        }

        let mut deleted_statement = connection
            .prepare(
                "SELECT task.id, task.title, task.project_id, project.title, parent.title,
                    task.is_backlog, task.notes
                 FROM tasks task
                 JOIN projects project ON project.id = task.project_id
                 LEFT JOIN tasks parent ON parent.id = task.parent_id
                 WHERE task.deleted_at IS NOT NULL
                   AND (task.parent_id IS NULL OR parent.deleted_at IS NULL)
                 ORDER BY task.deleted_at DESC, task.id ASC",
            )
            .map_err(|error| error.to_string())?;
        let deleted_rows = deleted_statement
            .query_map([], |row| {
                Ok((
                    TaskSearchResult {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        project_id: row.get(2)?,
                        project_title: row.get(3)?,
                        parent_title: row.get(4)?,
                        is_done: false,
                        is_backlog: row.get(5)?,
                        matched_in_notes: false,
                        matched_in_tag: false,
                    },
                    row.get::<_, String>(6)?,
                ))
            })
            .map_err(|error| error.to_string())?;
        let mut deleted_results = Vec::new();
        for row in deleted_rows {
            let (mut item, notes) = row.map_err(|error| error.to_string())?;
            let title_matches = item.title.to_lowercase().contains(&needle);
            let notes_match = notes.to_lowercase().contains(&needle);
            if !title_matches && !notes_match && !matching_deleted_parents.contains(&item.id) {
                continue;
            }
            item.matched_in_notes = !title_matches && notes_match;
            deleted_results.push(item);
        }
        let available = 50usize.saturating_sub(projects.len());
        let reserved_deleted = deleted_results.len().min(5).min(available);
        results.truncate(available - reserved_deleted);
        deleted_results.truncate(available - results.len());
        Ok(TaskSearchResponse {
            projects,
            results,
            deleted_results,
            has_hidden_completed,
        })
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

    pub fn list_projects(&self) -> rusqlite::Result<Vec<Project>> {
        let connection = self.connect()?;
        let mut statement = connection.prepare(
            "SELECT id, title, is_enable_backlog, is_hidden_from_menu, folder_id FROM projects ORDER BY order_key ASC, id ASC",
        )?;
        let rows = statement.query_map([], |row| {
            Ok(Project {
                id: row.get(0)?,
                title: row.get(1)?,
                is_enable_backlog: row.get(2)?,
                is_hidden_from_menu: row.get(3)?,
                folder_id: row.get(4)?,
            })
        })?;
        rows.collect()
    }

    pub fn list_project_folders(&self) -> rusqlite::Result<Vec<ProjectFolder>> {
        let connection = self.connect()?;
        let mut statement = connection.prepare(
            "SELECT id, title, order_key, parent_id FROM project_folders
             ORDER BY order_key ASC, id ASC",
        )?;
        let rows = statement.query_map([], |row| {
            Ok(ProjectFolder {
                id: row.get(0)?,
                title: row.get(1)?,
                order_key: row.get(2)?,
                parent_id: row.get(3)?,
            })
        })?;
        rows.collect()
    }

    pub fn create_project_folder(
        &self,
        title: &str,
        parent_id: Option<&str>,
    ) -> Result<ProjectFolder, String> {
        let title = title.trim();
        if title.is_empty() {
            return Err("A pasta precisa de um nome.".to_owned());
        }
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        if let Some(parent_id) = parent_id {
            let exists: bool = transaction
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM project_folders WHERE id = ?1)",
                    [parent_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if !exists {
                return Err("Pasta de destino não encontrada.".to_owned());
            }
        }
        let next_order: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(order_key), 0) + 1 FROM project_folders",
                [],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        let folder = ProjectFolder {
            id: Uuid::now_v7().to_string(),
            title: title.to_owned(),
            order_key: next_order,
            parent_id: parent_id.map(str::to_owned),
        };
        transaction
            .execute(
                "INSERT INTO project_folders (id, title, order_key, parent_id)
                 VALUES (?1, ?2, ?3, ?4)",
                params![folder.id, folder.title, folder.order_key, folder.parent_id],
            )
            .map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(folder)
    }

    pub fn rename_project_folder(
        &self,
        folder_id: &str,
        title: &str,
    ) -> Result<ProjectFolder, String> {
        let title = title.trim();
        if title.is_empty() {
            return Err("A pasta precisa de um nome.".to_owned());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE project_folders SET title = ?2 WHERE id = ?1",
                params![folder_id, title],
            )
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Pasta não encontrada.".to_owned());
        }
        read_project_folder(&connection, folder_id)
    }

    pub fn delete_project_folder(&self, folder_id: &str) -> Result<bool, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let parent_id: Option<Option<String>> = transaction
            .query_row(
                "SELECT parent_id FROM project_folders WHERE id = ?1",
                [folder_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        let Some(parent_id) = parent_id else {
            return Err("Pasta não encontrada.".to_owned());
        };
        transaction
            .execute(
                "UPDATE project_folders SET parent_id = ?1 WHERE parent_id = ?2",
                params![parent_id, folder_id],
            )
            .map_err(|error| error.to_string())?;
        transaction
            .execute(
                "UPDATE projects SET folder_id = ?1 WHERE folder_id = ?2",
                params![parent_id, folder_id],
            )
            .map_err(|error| error.to_string())?;
        transaction
            .execute("DELETE FROM project_folders WHERE id = ?1", [folder_id])
            .map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(true)
    }

    pub fn set_project_folder(
        &self,
        project_id: &str,
        folder_id: Option<&str>,
    ) -> Result<Project, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        if let Some(folder_id) = folder_id {
            let exists: bool = connection
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM project_folders WHERE id = ?1)",
                    [folder_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if !exists {
                return Err("Pasta não encontrada.".to_owned());
            }
        }
        let changed = connection
            .execute(
                "UPDATE projects SET folder_id = ?1 WHERE id = ?2",
                params![folder_id, project_id],
            )
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Projeto não encontrado.".to_owned());
        }
        read_project(&connection, project_id)
    }

    pub fn move_project(
        &self,
        project_id: &str,
        folder_id: Option<&str>,
        before_project_id: Option<&str>,
    ) -> Result<Vec<Project>, String> {
        if project_id == INBOX_PROJECT_ID {
            return Err("A Caixa de entrada não pode ser movida.".to_owned());
        }
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let project_folder: Option<Option<String>> = transaction
            .query_row(
                "SELECT folder_id FROM projects WHERE id = ?1",
                [project_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        if project_folder.is_none() {
            return Err("Projeto não encontrado.".to_owned());
        }
        if let Some(folder_id) = folder_id {
            let exists: bool = transaction
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM project_folders WHERE id = ?1)",
                    [folder_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if !exists {
                return Err("Pasta não encontrada.".to_owned());
            }
        }
        if let Some(before_id) = before_project_id {
            let before_folder: Option<Option<String>> = transaction
                .query_row(
                    "SELECT folder_id FROM projects WHERE id = ?1",
                    [before_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|error| error.to_string())?;
            let Some(before_folder) = before_folder else {
                return Err("Projeto de destino não encontrado.".to_owned());
            };
            if before_folder.as_deref() != folder_id {
                return Err("O projeto de destino não está na pasta indicada.".to_owned());
            }
            if before_id == project_id {
                return self.list_projects().map_err(|error| error.to_string());
            }
        }
        transaction
            .execute(
                "UPDATE projects SET folder_id = ?1 WHERE id = ?2",
                params![folder_id, project_id],
            )
            .map_err(|error| error.to_string())?;
        let mut ids: Vec<String> = {
            let mut statement = transaction
                .prepare(
                    "SELECT id FROM projects WHERE folder_id IS ?1
                     ORDER BY order_key ASC, id ASC",
                )
                .map_err(|error| error.to_string())?;
            let rows = statement
                .query_map([folder_id], |row| row.get(0))
                .map_err(|error| error.to_string())?;
            rows.collect::<rusqlite::Result<Vec<_>>>()
                .map_err(|error| error.to_string())?
        };
        ids.retain(|id| id != project_id);
        let index = match before_project_id {
            Some(before_id) => ids
                .iter()
                .position(|id| id == before_id)
                .ok_or_else(|| "Projeto de destino não encontrado na pasta.".to_owned())?,
            None => ids.len(),
        };
        ids.insert(index, project_id.to_owned());
        for (position, id) in ids.iter().enumerate() {
            transaction
                .execute(
                    "UPDATE projects SET order_key = ?1 WHERE id = ?2",
                    params![position as i64 + 1, id],
                )
                .map_err(|error| error.to_string())?;
        }
        transaction.commit().map_err(|error| error.to_string())?;
        self.list_projects().map_err(|error| error.to_string())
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
                 AND (?2 OR EXISTS (SELECT 1 FROM projects WHERE id = ?1))",
                params![project_id, project_id == TODAY_CONTEXT_ID],
            )
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Projeto não encontrado.".to_owned());
        }
        Ok(project_id.to_owned())
    }

    pub fn create_project(&self, title: &str) -> Result<Project, String> {
        let title = title.trim();
        if title.is_empty() {
            return Err("O projeto precisa de um título.".to_owned());
        }
        let project = Project {
            id: Uuid::now_v7().to_string(),
            title: title.to_owned(),
            is_enable_backlog: false,
            is_hidden_from_menu: false,
            folder_id: None,
        };
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let next_order: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(order_key), 0) + 1 FROM projects",
                [],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        transaction
            .execute(
                "INSERT INTO projects (id, title, order_key) VALUES (?1, ?2, ?3)",
                params![project.id, project.title, next_order],
            )
            .map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(project)
    }

    pub fn rename_project(&self, project_id: &str, title: &str) -> Result<Project, String> {
        if project_id == INBOX_PROJECT_ID {
            return Err("A Inbox não pode ser renomeada.".to_owned());
        }
        let title = title.trim();
        if title.is_empty() {
            return Err("O projeto precisa de um título.".to_owned());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE projects SET title = ?2 WHERE id = ?1",
                params![project_id, title],
            )
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Projeto não encontrado.".to_owned());
        }
        read_project(&connection, project_id)
    }

    pub fn set_project_hidden(&self, project_id: &str, hidden: bool) -> Result<Project, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE projects SET is_hidden_from_menu = ?1 WHERE id = ?2",
                params![hidden, project_id],
            )
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Projeto não encontrado.".to_owned());
        }
        read_project(&connection, project_id)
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

    pub fn list_tags(&self) -> rusqlite::Result<Vec<Tag>> {
        let connection = self.connect()?;
        let mut statement = connection.prepare("SELECT id, title, created FROM tags")?;
        let rows = statement.query_map([], |row| {
            Ok(Tag {
                id: row.get(0)?,
                title: row.get(1)?,
                created: row.get(2)?,
            })
        })?;
        let mut tags: Vec<Tag> = rows.collect::<rusqlite::Result<_>>()?;
        tags.sort_by(|left, right| {
            sortable_title(&left.title)
                .cmp(&sortable_title(&right.title))
                .then_with(|| left.id.cmp(&right.id))
        });
        Ok(tags)
    }

    pub fn create_tag(&self, title: &str) -> Result<Tag, String> {
        let title = title.trim();
        if title.is_empty() {
            return Err("A etiqueta precisa de um título.".to_owned());
        }
        if title.chars().count() > 60 {
            return Err("A etiqueta deve ter até 60 caracteres.".to_owned());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let existing: Option<Tag> = {
            let mut statement = connection
                .prepare("SELECT id, title, created FROM tags")
                .map_err(|error| error.to_string())?;
            let rows = statement
                .query_map([], |row| {
                    Ok(Tag {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        created: row.get(2)?,
                    })
                })
                .map_err(|error| error.to_string())?;
            let mut match_found = None;
            for row in rows {
                let tag = row.map_err(|error| error.to_string())?;
                if tag.title.to_lowercase() == title.to_lowercase() {
                    match_found = Some(tag);
                    break;
                }
            }
            match_found
        };
        if let Some(tag) = existing {
            return Err(format!("Já existe a etiqueta «{}».", tag.title));
        }
        let tag = Tag {
            id: Uuid::now_v7().to_string(),
            title: title.to_owned(),
            created: now_ms()?,
        };
        connection
            .execute(
                "INSERT INTO tags (id, title, created) VALUES (?1, ?2, ?3)",
                params![tag.id, tag.title, tag.created],
            )
            .map_err(|error| error.to_string())?;
        Ok(tag)
    }

    pub fn rename_tag(&self, id: &str, title: &str) -> Result<Tag, String> {
        let title = title.trim();
        if title.is_empty() {
            return Err("A etiqueta precisa de um título.".to_owned());
        }
        if title.chars().count() > 60 {
            return Err("A etiqueta deve ter até 60 caracteres.".to_owned());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let existing: Option<(String, String)> = connection
            .query_row("SELECT id, title FROM tags WHERE id = ?1", [id], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .optional()
            .map_err(|error| error.to_string())?;
        let (_, current_title) = existing.ok_or_else(|| "Etiqueta não encontrada.".to_owned())?;
        if current_title != title {
            let mut statement = connection
                .prepare("SELECT id, title FROM tags WHERE id <> ?1")
                .map_err(|error| error.to_string())?;
            let rows = statement
                .query_map([id], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                })
                .map_err(|error| error.to_string())?;
            for row in rows {
                let (_, other_title) = row.map_err(|error| error.to_string())?;
                if other_title.to_lowercase() == title.to_lowercase() {
                    return Err(format!("Já existe a etiqueta «{other_title}»."));
                }
            }
        }
        connection
            .execute(
                "UPDATE tags SET title = ?2 WHERE id = ?1",
                params![id, title],
            )
            .map_err(|error| error.to_string())?;
        connection
            .query_row(
                "SELECT id, title, created FROM tags WHERE id = ?1",
                [id],
                |row| {
                    Ok(Tag {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        created: row.get(2)?,
                    })
                },
            )
            .map_err(|error| error.to_string())
    }

    pub fn delete_tag(&self, id: &str) -> Result<(), String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute("DELETE FROM tags WHERE id = ?1", [id])
            .map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        connection
            .execute(
                "DELETE FROM app_state WHERE key = 'active_tag_id' AND value = ?1",
                [id],
            )
            .map_err(|error| error.to_string())?;
        Ok(())
    }

    pub fn active_tag_id(&self) -> Result<Option<String>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let value: Option<String> = connection
            .query_row(
                "SELECT value FROM app_state WHERE key = 'active_tag_id'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        let Some(tag_id) = value else {
            return Ok(None);
        };
        let exists: bool = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
                [&tag_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if exists {
            Ok(Some(tag_id))
        } else {
            connection
                .execute("DELETE FROM app_state WHERE key = 'active_tag_id'", [])
                .map_err(|error| error.to_string())?;
            Ok(None)
        }
    }

    pub fn set_active_tag_id(&self, tag_id: Option<&str>) -> Result<Option<String>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        match tag_id {
            Some(tag_id) => {
                let exists: bool = connection
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
                        [tag_id],
                        |row| row.get(0),
                    )
                    .map_err(|error| error.to_string())?;
                if !exists {
                    return Err("Etiqueta não encontrada.".to_owned());
                }
                connection
                    .execute(
                        "INSERT INTO app_state (key, value) VALUES ('active_tag_id', ?1)
                         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                        [tag_id],
                    )
                    .map_err(|error| error.to_string())?;
                Ok(Some(tag_id.to_owned()))
            }
            None => {
                connection
                    .execute("DELETE FROM app_state WHERE key = 'active_tag_id'", [])
                    .map_err(|error| error.to_string())?;
                Ok(None)
            }
        }
    }

    pub fn set_task_tags(&self, id: &str, tag_ids: &[String]) -> Result<Task, String> {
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
        let mut unique_ids: Vec<String> = Vec::new();
        for tag_id in tag_ids {
            if !unique_ids.iter().any(|existing| existing == tag_id) {
                unique_ids.push(tag_id.clone());
            }
        }
        for tag_id in &unique_ids {
            let known: bool = transaction
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
                    [tag_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if !known {
                return Err("Etiqueta não encontrada.".to_owned());
            }
        }
        transaction
            .execute("DELETE FROM task_tags WHERE task_id = ?1", [id])
            .map_err(|error| error.to_string())?;
        for tag_id in &unique_ids {
            transaction
                .execute(
                    "INSERT INTO task_tags (task_id, tag_id) VALUES (?1, ?2)",
                    params![id, tag_id],
                )
                .map_err(|error| error.to_string())?;
        }
        let task = read_task(&transaction, id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(task)
    }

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

    pub fn set_project_backlog_enabled(
        &self,
        project_id: &str,
        enabled: bool,
    ) -> Result<Project, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let changed = transaction
            .execute(
                "UPDATE projects SET is_enable_backlog = ?1 WHERE id = ?2",
                params![enabled, project_id],
            )
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Projeto não encontrado.".to_owned());
        }
        if !enabled {
            let backlog_ids: Vec<String> = {
                let mut statement = transaction
                    .prepare(
                        "SELECT id FROM tasks WHERE project_id = ?1 AND parent_id IS NULL
                         AND is_backlog = 1 ORDER BY order_key DESC",
                    )
                    .map_err(|error| error.to_string())?;
                let result = statement
                    .query_map([project_id], |row| row.get(0))
                    .map_err(|error| error.to_string())?
                    .collect::<rusqlite::Result<_>>()
                    .map_err(|error| error.to_string())?;
                result
            };
            let mut bottom_order: i64 = transaction
                .query_row(
                    "SELECT COALESCE(MIN(order_key), 0) FROM tasks
                     WHERE project_id = ?1 AND parent_id IS NULL AND is_backlog = 0",
                    [project_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            for id in backlog_ids {
                bottom_order -= 1;
                transaction
                    .execute(
                        "UPDATE tasks SET is_backlog = 0, order_key = ?1 WHERE id = ?2",
                        params![bottom_order, id],
                    )
                    .map_err(|error| error.to_string())?;
            }
        }
        let project = read_project(&transaction, project_id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(project)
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

    pub fn set_done(&self, id: &str, is_done: bool) -> Result<Task, String> {
        let done_on = if is_done { Some(now_ms()?) } else { None };
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE tasks SET is_done = ?1, done_on = ?2
                 WHERE id = ?3 AND deleted_at IS NULL",
                params![is_done, done_on, id],
            )
            .map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        read_task(&connection, id)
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

fn read_backup_document(connection: &Connection) -> Result<BackupDocument, String> {
    let projects = {
        let mut statement = connection
            .prepare(
                "SELECT id, title, order_key, is_enable_backlog, is_hidden_from_menu, folder_id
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
                    notes, time_spent, time_estimate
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
    };
    Ok(BackupDocument {
        format_version: BACKUP_FORMAT_VERSION,
        source: BACKUP_SOURCE.to_owned(),
        created_at: now_ms()?,
        project_folders,
        projects,
        tasks,
        tags,
        task_tags,
        task_time,
        state,
    })
}

fn validate_backup_name(name: &str) -> Result<(), String> {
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

fn super_productivity_document(data: &SpData) -> Result<BackupDocument, String> {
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
        projects,
        tasks,
        tags,
        task_tags: links,
        task_time,
        state: BackupState {
            active_project_id,
            day_start: "00:00".to_owned(),
            today_order: None,
        },
    })
}

fn validate_backup(document: &BackupDocument) -> Result<(), String> {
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
    if document.state.active_project_id != TODAY_CONTEXT_ID
        && !project_ids.contains(&document.state.active_project_id)
    {
        return Err("O contexto ativo do backup não existe.".to_owned());
    }
    valid_hh_mm(&document.state.day_start)?;
    Ok(())
}

fn valid_hh_mm(value: &str) -> Result<(), String> {
    let bytes = value.as_bytes();
    let valid = bytes.len() == 5
        && bytes[0].is_ascii_digit()
        && bytes[1].is_ascii_digit()
        && bytes[2] == b':'
        && bytes[3].is_ascii_digit()
        && bytes[4].is_ascii_digit();
    if !valid {
        return Err(format!("Hora inválida: {value}."));
    }
    let hours: u32 = value[0..2]
        .parse()
        .map_err(|_| "Hora inválida.".to_owned())?;
    let minutes: u32 = value[3..5]
        .parse()
        .map_err(|_| "Hora inválida.".to_owned())?;
    if hours > 23 || minutes > 59 {
        return Err(format!("Hora inválida: {value}."));
    }
    Ok(())
}

fn write_backup_document(connection: &Connection, document: &BackupDocument) -> Result<(), String> {
    connection
        .execute_batch(
            "DELETE FROM task_time;
             DELETE FROM task_tags;
             DELETE FROM tasks;
             DELETE FROM tags;
             DELETE FROM projects;
             DELETE FROM project_folders;
             DELETE FROM app_state;",
        )
        .map_err(|error| error.to_string())?;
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
                    is_hidden_from_menu, folder_id)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    project.id,
                    project.title,
                    project.order_key,
                    project.is_enable_backlog,
                    project.is_hidden_from_menu,
                    project.folder_id
                ],
            )
            .map_err(|error| error.to_string())?;
    }
    let mut ordered: Vec<&BackupTask> = document.tasks.iter().collect();
    ordered.sort_by_key(|task| task.parent_id.is_some());
    for task in ordered {
        connection
            .execute(
                "INSERT INTO tasks (id, title, created, is_done, done_on, deleted_at,
                    delete_group, order_key, project_id, parent_id, is_backlog, due_day,
                    due_with_time, notes, time_spent, time_estimate)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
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
                    task.time_estimate
                ],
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

fn read_timer(connection: &Connection) -> Result<Option<Timer>, String> {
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

fn add_time_for_day(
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

fn accumulate_timer(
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

fn read_today_order(connection: &Connection, day: &str) -> Result<Vec<String>, String> {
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

fn list_for_today_on(
    connection: &Connection,
    day: &str,
    start_ms: i64,
    end_ms: i64,
) -> Result<Vec<Task>, String> {
    let mut statement = connection
        .prepare(
            "SELECT id, title, created, is_done, done_on, project_id, parent_id, is_backlog, due_day, due_with_time, notes, time_spent, time_estimate
             FROM tasks WHERE deleted_at IS NULL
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

fn migrate_v2_to_v3(connection: &Connection) -> rusqlite::Result<()> {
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

fn migrate_v3_to_v4(connection: &Connection) -> rusqlite::Result<()> {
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

fn migrate_v4_to_v5(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN parent_id TEXT REFERENCES tasks(id);
         ALTER TABLE tasks ADD COLUMN delete_group TEXT;
         CREATE INDEX tasks_parent_order ON tasks(parent_id, order_key ASC);
         PRAGMA user_version = 5;
         COMMIT;",
    )
}

fn migrate_v5_to_v6(connection: &Connection) -> rusqlite::Result<()> {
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

fn migrate_v6_to_v7(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN due_day TEXT;
         CREATE INDEX tasks_due_day ON tasks(due_day) WHERE deleted_at IS NULL;
         PRAGMA user_version = 7;
         COMMIT;",
    )
}

fn migrate_v7_to_v8(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN due_with_time INTEGER;
         CREATE INDEX tasks_due_with_time ON tasks(due_with_time) WHERE deleted_at IS NULL;
         PRAGMA user_version = 8;
         COMMIT;",
    )
}

fn migrate_v8_to_v9(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN notes TEXT NOT NULL DEFAULT '';
         PRAGMA user_version = 9;
         COMMIT;",
    )
}

fn migrate_v9_to_v10(connection: &Connection) -> rusqlite::Result<()> {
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

fn migrate_v10_to_v11(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN time_spent INTEGER NOT NULL DEFAULT 0;
         PRAGMA user_version = 11;
         COMMIT;",
    )
}

fn migrate_v11_to_v12(connection: &Connection) -> rusqlite::Result<()> {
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

fn migrate_v12_to_v13(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE tasks ADD COLUMN time_estimate INTEGER;
         PRAGMA user_version = 13;
         COMMIT;",
    )
}

fn migrate_v13_to_v14(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(
        "BEGIN;
         ALTER TABLE projects ADD COLUMN is_hidden_from_menu INTEGER NOT NULL DEFAULT 0
           CHECK (is_hidden_from_menu IN (0, 1));
         PRAGMA user_version = 14;
         COMMIT;",
    )
}

fn migrate_v14_to_v15(connection: &Connection) -> rusqlite::Result<()> {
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

fn task_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        title: row.get(1)?,
        created: row.get(2)?,
        is_done: row.get(3)?,
        done_on: row.get(4)?,
        project_id: row.get(5)?,
        parent_id: row.get(6)?,
        is_backlog: row.get(7)?,
        due_day: row.get(8)?,
        due_with_time: row.get(9)?,
        notes: row.get(10)?,
        time_spent: row.get(11)?,
        time_estimate: row.get(12)?,
        tags: Vec::new(),
    })
}

fn valid_title(title: &str) -> Result<String, String> {
    let title = title.trim();
    if title.is_empty() {
        Err("A tarefa precisa de um título.".to_owned())
    } else {
        Ok(title.to_owned())
    }
}

fn valid_day(day: &str) -> Result<(), String> {
    let bytes = day.as_bytes();
    if bytes.len() != 10
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || !bytes
            .iter()
            .enumerate()
            .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
    {
        return Err("A data deve ter o formato YYYY-MM-DD.".to_owned());
    }
    let year: u32 = day[0..4]
        .parse()
        .map_err(|error: std::num::ParseIntError| error.to_string())?;
    let month: usize = day[5..7]
        .parse()
        .map_err(|error: std::num::ParseIntError| error.to_string())?;
    let day_number: u32 = day[8..10]
        .parse()
        .map_err(|error: std::num::ParseIntError| error.to_string())?;
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let month_lengths = [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    if !(1..=12).contains(&month) || day_number == 0 || day_number > month_lengths[month - 1] {
        return Err("Data de calendário inválida.".to_owned());
    }
    Ok(())
}

fn now_ms() -> Result<i64, String> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .map_err(|error| error.to_string())
}

fn ensure_changed(changed: usize) -> Result<(), String> {
    if changed == 1 {
        Ok(())
    } else {
        Err("Tarefa não encontrada.".to_owned())
    }
}

fn read_task(connection: &Connection, id: &str) -> Result<Task, String> {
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

fn tags_for_task_ids(
    connection: &Connection,
    ids: &[String],
) -> rusqlite::Result<HashMap<String, Vec<Tag>>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let placeholders = vec!["?"; ids.len()].join(", ");
    let sql = format!(
        "SELECT link.task_id, tag.id, tag.title, tag.created
         FROM task_tags link
         JOIN tags tag ON tag.id = link.tag_id
         WHERE link.task_id IN ({placeholders})
         ORDER BY tag.title COLLATE NOCASE ASC, tag.id ASC"
    );
    let mut statement = connection.prepare(&sql)?;
    let rows = statement.query_map(rusqlite::params_from_iter(ids.iter()), |row| {
        Ok((
            row.get::<_, String>(0)?,
            Tag {
                id: row.get(1)?,
                title: row.get(2)?,
                created: row.get(3)?,
            },
        ))
    })?;
    let mut tags: HashMap<String, Vec<Tag>> = HashMap::new();
    for row in rows {
        let (task_id, tag) = row?;
        tags.entry(task_id).or_default().push(tag);
    }
    Ok(tags)
}

fn sortable_title(title: &str) -> String {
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

fn copy_task_tags(
    connection: &Connection,
    source_id: &str,
    target_id: &str,
) -> rusqlite::Result<()> {
    connection.execute(
        "INSERT OR IGNORE INTO task_tags (task_id, tag_id)
         SELECT ?1, tag_id FROM task_tags WHERE task_id = ?2",
        params![target_id, source_id],
    )?;
    Ok(())
}

fn attach_tags(connection: &Connection, tasks: &mut [Task]) -> rusqlite::Result<()> {
    let ids: Vec<String> = tasks.iter().map(|task| task.id.clone()).collect();
    let mut tags = tags_for_task_ids(connection, &ids)?;
    for task in tasks.iter_mut() {
        task.tags = tags.remove(&task.id).unwrap_or_default();
    }
    Ok(())
}

fn read_project_folder(connection: &Connection, id: &str) -> Result<ProjectFolder, String> {
    connection
        .query_row(
            "SELECT id, title, order_key, parent_id FROM project_folders WHERE id = ?1",
            [id],
            |row| {
                Ok(ProjectFolder {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    order_key: row.get(2)?,
                    parent_id: row.get(3)?,
                })
            },
        )
        .map_err(|error| error.to_string())
}

fn read_project(connection: &Connection, id: &str) -> Result<Project, String> {
    connection
        .query_row(
            "SELECT id, title, is_enable_backlog, is_hidden_from_menu, folder_id FROM projects WHERE id = ?1",
            [id],
            |row| {
                Ok(Project {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    is_enable_backlog: row.get(2)?,
                    is_hidden_from_menu: row.get(3)?,
                    folder_id: row.get(4)?,
                })
            },
        )
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::{Project, TaskStore, INBOX_PROJECT_ID, TODAY_CONTEXT_ID};
    use rusqlite::Connection;
    use std::path::PathBuf;

    fn test_path() -> PathBuf {
        std::env::temp_dir()
            .join(format!("todo-rust-test-{}", uuid::Uuid::now_v7()))
            .join("tasks.sqlite3")
    }

    fn cleanup(path: &PathBuf) {
        std::fs::remove_dir_all(path.parent().unwrap()).unwrap();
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
    fn projects_separate_tasks_and_survive_restart() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        assert_eq!(store.list_projects().unwrap()[0].id, INBOX_PROJECT_ID);
        assert_eq!(store.active_project_id().unwrap(), INBOX_PROJECT_ID);
        let project = store.create_project("  Work  ").unwrap();
        assert_eq!(project.title, "Work");
        assert_eq!(
            store.set_active_project_id(&project.id).unwrap(),
            project.id
        );
        assert!(store.set_active_project_id("missing-project").is_err());
        let inbox_task = store.create("Inbox task").unwrap();
        let work_task = store.create_in_project("Work task", &project.id).unwrap();
        assert_eq!(
            store.list_for_project(INBOX_PROJECT_ID).unwrap(),
            vec![inbox_task]
        );
        assert_eq!(
            store.list_for_project(&project.id).unwrap(),
            vec![work_task.clone()]
        );
        assert!(store
            .create_in_project("Invalid", "missing-project")
            .is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.list_projects().unwrap()[1], project);
        assert_eq!(reopened.active_project_id().unwrap(), project.id);
        assert_eq!(
            reopened.list_for_project(&project.id).unwrap(),
            vec![work_task]
        );
        drop(reopened);
        cleanup(&path);
    }

    #[test]
    fn search_finds_live_tasks_across_projects_and_reports_hidden_completed() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let work = store.create_project("Work").unwrap();
        store.set_project_backlog_enabled(&work.id, true).unwrap();
        let parent = store.create_in_project("Project parent", &work.id).unwrap();
        let child = store.create_subtask(&parent.id, "Árvore pequena").unwrap();
        let backlog = store.create_in_project("Árvore backlog", &work.id).unwrap();
        store.set_task_backlog(&backlog.id, true).unwrap();
        let done = store.create("Árvore concluída").unwrap();
        store.set_done(&done.id, true).unwrap();
        let deleted = store.create("Árvore apagada").unwrap();
        store.delete(&deleted.id).unwrap();

        assert!(store
            .search_tasks("árvore inexistente", false)
            .unwrap()
            .results
            .is_empty());
        let active = store.search_tasks("  áRv  ", false).unwrap();
        assert_eq!(active.results.len(), 2);
        assert!(active.has_hidden_completed);
        assert!(active.results.iter().any(|item| item.id == child.id
            && item.parent_title.as_deref() == Some("Project parent")
            && item.project_title == "Work"));
        assert!(active
            .results
            .iter()
            .any(|item| item.id == backlog.id && item.is_backlog));
        assert!(!active.results.iter().any(|item| item.id == deleted.id));
        let all = store.search_tasks("árv", true).unwrap();
        assert_eq!(all.results.len(), 3);
        assert!(!all.has_hidden_completed);
        assert!(all
            .results
            .iter()
            .any(|item| item.id == done.id && item.is_done));
        assert!(store.search_tasks("   ", true).unwrap().results.is_empty());
        assert!(store.search_tasks(&"a".repeat(201), false).is_err());
        assert!(store.set_active_project_id("SEARCH").is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.active_project_id().unwrap(), INBOX_PROJECT_ID);
        assert_eq!(
            reopened.search_tasks("ÁRV", false).unwrap().results.len(),
            2
        );
        drop(reopened);
        cleanup(&path);
    }

    #[test]
    fn search_lists_projects_before_tasks_with_one_shared_limit() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Árvore principal").unwrap();
        let task = store.create("Árvore tarefa").unwrap();
        let response = store.search_tasks("árv", false).unwrap();
        assert_eq!(response.projects, vec![project]);
        assert_eq!(response.results.len(), 1);
        assert_eq!(response.results[0].id, task.id);

        for index in 0..50 {
            store.create_project(&format!("Árvore {index:02}")).unwrap();
        }
        let capped = store.search_tasks("árv", false).unwrap();
        assert_eq!(capped.projects.len(), 50);
        assert!(capped.results.is_empty());
        assert_eq!(store.search_tasks(" ", false).unwrap().projects.len(), 0);
        drop(store);
        cleanup(&path);
    }

    #[test]
    fn project_rename_preserves_identity_tasks_and_active_selection() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Antes").unwrap();
        let task = store.create_in_project("Tarefa", &project.id).unwrap();
        store.set_active_project_id(&project.id).unwrap();
        assert_eq!(
            store
                .rename_project(&project.id, "  Depois  ")
                .unwrap()
                .title,
            "Depois"
        );
        assert_eq!(store.active_project_id().unwrap(), project.id);
        assert_eq!(
            store.list_for_project(&project.id).unwrap(),
            vec![task.clone()]
        );
        assert_eq!(
            store.search_tasks("depois", false).unwrap().projects[0].id,
            project.id
        );
        assert!(store.rename_project(&project.id, "   ").is_err());
        assert!(store
            .rename_project(INBOX_PROJECT_ID, "Outra Inbox")
            .is_err());
        assert!(store.rename_project("missing", "Nome").is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.active_project_id().unwrap(), project.id);
        assert_eq!(reopened.list_projects().unwrap()[1].title, "Depois");
        assert_eq!(reopened.list_for_project(&project.id).unwrap(), vec![task]);
        drop(reopened);
        cleanup(&path);
    }

    #[test]
    fn project_visibility_is_private_to_the_menu_and_survives_restart() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Casa").unwrap();
        let task = store.create_in_project("Tarefa", &project.id).unwrap();
        assert!(!project.is_hidden_from_menu);
        assert!(
            !store
                .list_projects()
                .unwrap()
                .iter()
                .find(|item| item.id == project.id)
                .unwrap()
                .is_hidden_from_menu
        );
        assert!(
            store
                .set_project_hidden(&project.id, true)
                .unwrap()
                .is_hidden_from_menu
        );
        assert!(store.set_project_hidden("missing", true).is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let stored = reopened
            .list_projects()
            .unwrap()
            .into_iter()
            .find(|item| item.id == project.id)
            .unwrap();
        assert!(stored.is_hidden_from_menu);
        // A visibilidade só governa o menu lateral; a tarefa continua acessível.
        assert_eq!(
            reopened.list_for_project(&project.id).unwrap()[0].id,
            task.id
        );
        assert!(
            !reopened
                .set_project_hidden(&project.id, false)
                .unwrap()
                .is_hidden_from_menu
        );
        drop(reopened);
        cleanup(&path);
    }

    #[test]
    fn project_folders_nest_assign_projects_and_promote_children_on_delete() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let root = store.create_project_folder("Trabalho", None).unwrap();
        let child = store.create_project_folder("2026", Some(&root.id)).unwrap();
        assert_eq!(child.parent_id.as_deref(), Some(root.id.as_str()));
        assert_eq!(
            store
                .rename_project_folder(&child.id, "Este ano")
                .unwrap()
                .title,
            "Este ano"
        );
        let project = store.create_project("Casa").unwrap();
        assert_eq!(project.folder_id, None);
        let moved = store
            .set_project_folder(&project.id, Some(&child.id))
            .unwrap();
        assert_eq!(moved.folder_id.as_deref(), Some(child.id.as_str()));
        assert!(store
            .set_project_folder(&project.id, Some("missing"))
            .is_err());
        assert!(store.create_project_folder("   ", None).is_err());
        assert!(store.create_project_folder("X", Some("missing")).is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.list_project_folders().unwrap().len(), 2);
        let stored = reopened
            .list_projects()
            .unwrap()
            .into_iter()
            .find(|item| item.id == project.id)
            .unwrap();
        assert_eq!(stored.folder_id.as_deref(), Some(child.id.as_str()));

        // Apagar a pasta raiz promove a subpasta para a raiz.
        reopened.delete_project_folder(&root.id).unwrap();
        let folders = reopened.list_project_folders().unwrap();
        let promoted = folders.iter().find(|folder| folder.id == child.id).unwrap();
        assert_eq!(promoted.parent_id, None);
        assert!(reopened.delete_project_folder("missing").is_err());
        assert!(reopened.rename_project_folder("missing", "X").is_err());

        // Apagar a subpasta devolve o projeto à raiz.
        reopened.delete_project_folder(&child.id).unwrap();
        let stored = reopened
            .list_projects()
            .unwrap()
            .into_iter()
            .find(|item| item.id == project.id)
            .unwrap();
        assert_eq!(stored.folder_id, None);
        drop(reopened);
        cleanup(&path);
    }

    #[test]
    fn drag_moves_reorder_projects_and_change_their_folder() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let first = store.create_project("Primeiro").unwrap();
        let second = store.create_project("Segundo").unwrap();
        let third = store.create_project("Terceiro").unwrap();
        let root_titles = |projects: &[Project]| {
            projects
                .iter()
                .filter(|project| project.folder_id.is_none() && project.id != INBOX_PROJECT_ID)
                .map(|project| project.title.clone())
                .collect::<Vec<_>>()
        };
        let moved = store
            .move_project(&third.id, None, Some(&first.id))
            .unwrap();
        assert_eq!(root_titles(&moved), vec!["Terceiro", "Primeiro", "Segundo"]);
        let folder = store.create_project_folder("Casa", None).unwrap();
        let moved = store
            .move_project(&second.id, Some(&folder.id), None)
            .unwrap();
        assert_eq!(root_titles(&moved), vec!["Terceiro", "Primeiro"]);
        assert_eq!(
            moved
                .iter()
                .find(|project| project.id == second.id)
                .unwrap()
                .folder_id
                .as_deref(),
            Some(folder.id.as_str())
        );
        let folder_a = store.create_project_folder("A", None).unwrap();
        let fourth = store.create_project("Quarto").unwrap();
        let moved = store
            .move_project(&fourth.id, Some(&folder_a.id), None)
            .unwrap();
        let moved = store
            .move_project(&fourth.id, Some(&folder.id), Some(&second.id))
            .unwrap();
        let inside: Vec<&str> = moved
            .iter()
            .filter(|project| project.folder_id.as_deref() == Some(folder.id.as_str()))
            .map(|project| project.title.as_str())
            .collect();
        assert_eq!(inside, vec!["Quarto", "Segundo"]);
        let moved = store
            .move_project(&second.id, None, Some(&first.id))
            .unwrap();
        assert_eq!(root_titles(&moved), vec!["Terceiro", "Segundo", "Primeiro"]);
        assert!(store.move_project(INBOX_PROJECT_ID, None, None).is_err());
        assert!(store.move_project("missing", None, None).is_err());
        assert!(store
            .move_project(&first.id, Some("missing"), None)
            .is_err());
        assert!(store
            .move_project(&first.id, None, Some("missing"))
            .is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            root_titles(&reopened.list_projects().unwrap()),
            vec!["Terceiro", "Segundo", "Primeiro"]
        );
        drop(reopened);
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
    fn search_deleted_results_restore_original_family_and_individual_subtask() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let parent = store.create("Organizar trabalho").unwrap();
        let child = store
            .create_subtask(&parent.id, "Documento perdido")
            .unwrap();
        store.delete(&parent.id).unwrap();
        let found = store.search_tasks("perdido", false).unwrap();
        assert!(found.results.is_empty());
        assert_eq!(found.deleted_results.len(), 1);
        assert_eq!(found.deleted_results[0].id, parent.id);
        store.restore(&found.deleted_results[0].id).unwrap();
        let restored = store.list_for_project(INBOX_PROJECT_ID).unwrap();
        assert!(restored.iter().any(|task| task.id == parent.id));
        assert!(restored.iter().any(|task| task.id == child.id));

        store.delete(&child.id).unwrap();
        let individual = store.search_tasks("perdido", false).unwrap();
        assert_eq!(individual.deleted_results.len(), 1);
        assert_eq!(individual.deleted_results[0].id, child.id);
        store.restore(&child.id).unwrap();
        assert!(store
            .search_tasks("perdido", false)
            .unwrap()
            .deleted_results
            .is_empty());
        drop(store);
        cleanup(&path);
    }

    #[test]
    fn deleted_search_keeps_a_result_when_live_matches_fill_limit() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let deleted = store.create("Agulha eliminada").unwrap();
        store.delete(&deleted.id).unwrap();
        for index in 0..50 {
            store.create(&format!("Agulha ativa {index}")).unwrap();
        }
        let found = store.search_tasks("agulha", false).unwrap();
        assert_eq!(found.results.len(), 49);
        assert_eq!(found.deleted_results.len(), 1);
        assert_eq!(found.deleted_results[0].id, deleted.id);
        drop(store);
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
    fn project_backlog_moves_tasks_without_changing_their_project_or_children() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Work").unwrap();
        assert!(!project.is_enable_backlog);
        let first = store.create_in_project("First", &project.id).unwrap();
        let second = store.create_in_project("Second", &project.id).unwrap();
        let child = store.create_subtask(&first.id, "Child").unwrap();
        assert!(store.set_task_backlog(&first.id, true).is_err());
        assert!(store.set_task_backlog(&child.id, true).is_err());

        assert!(
            store
                .set_project_backlog_enabled(&project.id, true)
                .unwrap()
                .is_enable_backlog
        );
        assert!(store.set_task_backlog(&first.id, true).unwrap().is_backlog);
        assert!(store.set_task_backlog(&second.id, true).unwrap().is_backlog);
        assert_eq!(
            store
                .list_for_project(&project.id)
                .unwrap()
                .iter()
                .filter(|task| task.parent_id.is_none())
                .map(|task| task.id.as_str())
                .collect::<Vec<_>>(),
            vec![second.id.as_str(), first.id.as_str()]
        );
        store.set_done(&second.id, true).unwrap();
        assert!(store.move_task(&second.id, "down").unwrap());
        assert!(store.set_task_backlog(&first.id, false).unwrap().is_backlog == false);
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let tasks = reopened.list_for_project(&project.id).unwrap();
        assert_eq!(tasks[0].id, first.id);
        assert!(!tasks[0].is_backlog);
        assert_eq!(tasks[1].id, second.id);
        assert!(tasks[1].is_backlog);
        assert_eq!(tasks[2].id, child.id);
        assert_eq!(tasks[2].project_id, project.id);
        assert!(!reopened.move_task(&first.id, "down").unwrap());
        assert!(!reopened.move_task(&second.id, "up").unwrap());
        assert!(
            !reopened
                .set_project_backlog_enabled(&project.id, false)
                .unwrap()
                .is_enable_backlog
        );
        let regular = reopened.list_for_project(&project.id).unwrap();
        assert_eq!(regular[0].id, first.id);
        assert_eq!(regular[1].id, second.id);
        assert!(!regular[1].is_backlog);
        assert!(reopened
            .set_project_backlog_enabled("missing", true)
            .is_err());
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
            15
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
            15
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
    fn tags_are_created_assigned_copied_and_removed() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Tagged task").unwrap();
        let child = store.create_subtask(&task.id, "Child").unwrap();
        assert!(store.create_tag("   ").is_err());
        assert!(store.create_tag(&"x".repeat(61)).is_err());
        let urgent = store.create_tag("  Urgente  ").unwrap();
        assert_eq!(urgent.title, "Urgente");
        assert!(store.create_tag("urgente").is_err());
        store.create_tag("Época").unwrap();
        assert!(store.create_tag("época").is_err());
        let work = store.create_tag("Work").unwrap();
        let listed = store.list_tags().unwrap();
        assert_eq!(
            listed
                .iter()
                .map(|tag| tag.title.as_str())
                .collect::<Vec<_>>(),
            vec!["Época", "Urgente", "Work"]
        );

        let tagged = store
            .set_task_tags(
                &task.id,
                &[urgent.id.clone(), work.id.clone(), urgent.id.clone()],
            )
            .unwrap();
        assert_eq!(
            tagged
                .tags
                .iter()
                .map(|tag| tag.title.as_str())
                .collect::<Vec<_>>(),
            vec!["Urgente", "Work"]
        );
        store
            .set_task_tags(&child.id, &[urgent.id.clone()])
            .unwrap();
        assert!(store
            .set_task_tags(&task.id, &["missing".to_owned()])
            .is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let tasks = reopened.list_for_project(INBOX_PROJECT_ID).unwrap();
        assert_eq!(tasks[0].tags.len(), 2);
        assert_eq!(tasks[1].tags[0].title, "Urgente");

        let duplicate = reopened.duplicate_task(&task.id).unwrap();
        assert_eq!(
            duplicate
                .tags
                .iter()
                .map(|tag| tag.title.as_str())
                .collect::<Vec<_>>(),
            vec!["Urgente", "Work"]
        );
        let copied_child = reopened
            .list_for_project(INBOX_PROJECT_ID)
            .unwrap()
            .into_iter()
            .find(|item| item.parent_id.as_deref() == Some(duplicate.id.as_str()))
            .unwrap();
        assert_eq!(copied_child.tags[0].title, "Urgente");

        reopened.delete_tag(&work.id).unwrap();
        let refreshed = reopened.list().unwrap();
        let refreshed_task = refreshed.iter().find(|item| item.id == task.id).unwrap();
        assert_eq!(
            refreshed_task
                .tags
                .iter()
                .map(|tag| tag.title.as_str())
                .collect::<Vec<_>>(),
            vec!["Urgente"]
        );
        assert!(reopened.delete_tag(&work.id).is_err());
        drop(reopened);
        cleanup(&path);
    }

    #[test]
    fn tag_view_lists_tasks_across_projects() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Casa").unwrap();
        let inbox_task = store.create("Inbox task").unwrap();
        let home_parent = store.create_in_project("Home parent", &project.id).unwrap();
        let home_child = store.create_subtask(&home_parent.id, "Home child").unwrap();
        let other = store.create_in_project("Not tagged", &project.id).unwrap();
        let tag = store.create_tag("Semana").unwrap();
        assert!(store.list_for_tag("missing").is_err());
        for id in [&inbox_task.id, &home_parent.id, &home_child.id] {
            store
                .set_task_tags(id, std::slice::from_ref(&tag.id))
                .unwrap();
        }
        let tasks = store.list_for_tag(&tag.id).unwrap();
        let ids: Vec<&str> = tasks.iter().map(|task| task.id.as_str()).collect();
        assert_eq!(
            ids,
            vec![
                inbox_task.id.as_str(),
                home_parent.id.as_str(),
                home_child.id.as_str()
            ]
        );
        assert!(!ids.contains(&other.id.as_str()));
        assert_eq!(tasks[0].tags[0].title, "Semana");

        store.delete(&home_parent.id).unwrap();
        let remaining = store.list_for_tag(&tag.id).unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, inbox_task.id);
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.list_for_tag(&tag.id).unwrap().len(), 1);
        drop(reopened);
        cleanup(&path);
    }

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
        assert_eq!(version, 15);
        drop(migrated);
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
    fn renaming_a_tag_keeps_links_and_rejects_duplicates() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Tagged").unwrap();
        let first = store.create_tag("Antiga").unwrap();
        let second = store.create_tag("Outra").unwrap();
        store
            .set_task_tags(&task.id, std::slice::from_ref(&first.id))
            .unwrap();
        assert!(store.rename_tag(&first.id, "   ").is_err());
        assert!(store.rename_tag(&first.id, "outra").is_err());
        let renamed = store.rename_tag(&first.id, "  Nova  ").unwrap();
        assert_eq!(renamed.title, "Nova");
        assert_eq!(renamed.id, first.id);
        assert!(store.rename_tag("missing", "Nada").is_err());
        let refreshed = store.list().unwrap();
        assert_eq!(refreshed[0].tags[0].title, "Nova");
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let tags = reopened.list_tags().unwrap();
        assert_eq!(
            tags.iter()
                .map(|tag| tag.title.as_str())
                .collect::<Vec<_>>(),
            vec!["Nova", "Outra"]
        );
        assert_eq!(second.title, "Outra");
        drop(reopened);
        cleanup(&path);
    }

    #[test]
    fn active_tag_persists_and_is_cleared_with_the_tag() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        assert_eq!(store.active_tag_id().unwrap(), None);
        let tag = store.create_tag("Semana").unwrap();
        assert!(store.set_active_tag_id(Some("missing")).is_err());
        assert_eq!(
            store.set_active_tag_id(Some(&tag.id)).unwrap(),
            Some(tag.id.clone())
        );
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.active_tag_id().unwrap(), Some(tag.id.clone()));
        assert_eq!(reopened.set_active_tag_id(None).unwrap(), None);
        assert_eq!(reopened.active_tag_id().unwrap(), None);
        reopened.set_active_tag_id(Some(&tag.id)).unwrap();
        reopened.delete_tag(&tag.id).unwrap();
        assert_eq!(reopened.active_tag_id().unwrap(), None);
        drop(reopened);
        cleanup(&path);
    }

    #[test]
    fn timer_splits_time_across_the_logical_day_boundary() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Late").unwrap();
        let now = super::now_ms().unwrap();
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
        assert_eq!(version, 15);
        drop(migrated);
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
        assert_eq!(version, 15);
        drop(migrated);
        cleanup(&path);
    }

    #[test]
    fn search_matches_tag_titles_and_flags_them() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Comprar pão").unwrap();
        let tag = store.create_tag("Semana").unwrap();
        store.set_task_tags(&task.id, &[tag.id]).unwrap();
        let response = store.search_tasks("semana", false).unwrap();
        assert_eq!(response.results.len(), 1);
        assert_eq!(response.results[0].id, task.id);
        assert!(response.results[0].matched_in_tag);
        assert!(!response.results[0].matched_in_notes);
        assert!(store
            .search_tasks("semana extra", false)
            .unwrap()
            .results
            .is_empty());
        drop(store);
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
        assert_eq!(version, 15);
        drop(migrated);
        cleanup(&path);
    }
}
