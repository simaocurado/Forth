use crate::models::task::Task;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedViewSection {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub included_tag_ids: Vec<String>,
    #[serde(default)]
    pub excluded_tag_ids: Vec<String>,
    #[serde(default)]
    pub is_parent_tasks_only: bool,
    #[serde(default)]
    pub assigned_task_ids: Vec<String>,
    #[serde(default)]
    pub task_order: Vec<String>,
    #[serde(default)]
    pub project_ids: Vec<String>,
    #[serde(default = "default_all_filter")]
    pub task_done_state: String,
    #[serde(default = "default_all_filter")]
    pub scheduled_state: String,
    #[serde(default = "default_all_filter")]
    pub backlog_state: String,
}

fn default_all_filter() -> String {
    "all".to_owned()
}

fn default_view_cols() -> i64 {
    3
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedView {
    pub id: String,
    pub title: String,
    pub layout: String,
    #[serde(default = "default_view_cols")]
    pub cols: i64,
    pub order_key: i64,
    pub sections: Vec<SavedViewSection>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MovedViewTask {
    pub view: SavedView,
    pub task: Task,
}
