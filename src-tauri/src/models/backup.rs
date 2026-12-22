use serde::Serialize;

pub const BACKUP_FORMAT_VERSION: u32 = 1;
pub const BACKUP_SOURCE: &str = "forth";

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
