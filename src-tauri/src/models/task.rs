use crate::models::project::Project;
use crate::models::tag::Tag;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskDeadline {
    pub task_id: String,
    pub day: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskAttachment {
    pub id: String,
    pub task_id: String,
    pub name: String,
    pub mime_type: String,
    pub bytes: Vec<u8>,
    pub created: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskAttachmentInfo {
    pub id: String,
    pub name: String,
    pub mime_type: String,
    pub size: usize,
    pub created: i64,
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchivedTask {
    pub task: Task,
    pub archived_day: String,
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
pub struct TodayOrder {
    pub(crate) day: String,
    pub(crate) ids: Vec<String>,
}

pub(crate) fn task_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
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
