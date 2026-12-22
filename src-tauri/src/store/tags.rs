use super::tasks::{ensure_changed, read_task, sortable_title};
use super::TaskStore;
use crate::db::now_ms;
use crate::models::*;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;
use uuid::Uuid;

impl TaskStore {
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
}

pub(super) fn tags_for_task_ids(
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

pub(super) fn copy_task_tags(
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

pub(super) fn attach_tags(connection: &Connection, tasks: &mut [Task]) -> rusqlite::Result<()> {
    let ids: Vec<String> = tasks.iter().map(|task| task.id.clone()).collect();
    let mut tags = tags_for_task_ids(connection, &ids)?;
    for task in tasks.iter_mut() {
        task.tags = tags.remove(&task.id).unwrap_or_default();
    }
    Ok(())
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
}
