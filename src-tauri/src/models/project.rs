use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub title: String,
    pub is_enable_backlog: bool,
    pub is_hidden_from_menu: bool,
    pub folder_id: Option<String>,
    pub icon: Option<String>,
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDetails {
    pub id: String,
    pub is_completed: bool,
    pub is_archived: bool,
    pub completed_at: Option<i64>,
    pub icon: Option<String>,
    pub color: Option<String>,
    pub notes: String,
    pub task_count: i64,
    pub done_count: i64,
    pub time_spent: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectHistoryEntry {
    pub day: String,
    pub ms: i64,
    pub task_count: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFolder {
    pub id: String,
    pub title: String,
    pub order_key: i64,
    pub parent_id: Option<String>,
    pub color: Option<String>,
}
