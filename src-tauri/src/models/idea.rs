use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarBlock {
    pub id: String,
    pub title: String,
    pub day: Option<String>,
    pub weekday: Option<i64>,
    pub start_minute: i64,
    pub end_minute: i64,
    pub source: String,
    pub external_uid: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeaNote {
    pub id: String,
    pub title: String,
    pub body: String,
    pub created: i64,
    pub updated: i64,
    #[serde(default)]
    pub attachment_count: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeaAttachment {
    pub id: String,
    #[serde(default)]
    pub note_id: Option<String>,
    pub name: String,
    pub mime_type: String,
    pub bytes: Vec<u8>,
    pub created: i64,
}
