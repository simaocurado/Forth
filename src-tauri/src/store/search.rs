use super::TaskStore;
use crate::models::*;
use std::collections::{HashMap, HashSet};

impl TaskStore {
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
                "SELECT id, title, is_enable_backlog, is_hidden_from_menu, folder_id, icon, color FROM projects WHERE is_archived = 0 ORDER BY order_key ASC, id ASC",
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
                    icon: row.get(5)?,
                    color: row.get(6)?,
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
             WHERE task.deleted_at IS NULL AND task.archived_day IS NULL AND project.is_archived = 0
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
}
