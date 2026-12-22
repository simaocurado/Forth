use super::projects::read_project;
use super::tasks::{create_next_repeat_task, ensure_changed, read_task};
use super::TaskStore;
use crate::db::now_ms;
use crate::models::*;
use crate::validation::*;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashSet;
use uuid::Uuid;

impl TaskStore {
    pub fn list_saved_views(&self) -> Result<Vec<SavedView>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        read_saved_views(&connection)
    }

    pub fn save_view(
        &self,
        id: Option<&str>,
        title: &str,
        layout: &str,
        cols: i64,
        sections: Vec<SavedViewSection>,
    ) -> Result<SavedView, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let view_id = id
            .map(str::to_owned)
            .unwrap_or_else(|| Uuid::now_v7().to_string());
        let existing_order: Option<i64> = connection
            .query_row(
                "SELECT order_key FROM saved_views WHERE id = ?1",
                [&view_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?;
        if id.is_some() && existing_order.is_none() {
            return Err("Vista não encontrada.".to_owned());
        }
        let order_key = match existing_order {
            Some(order) => order,
            None => connection
                .query_row(
                    "SELECT COALESCE(MAX(order_key), 0) + 1 FROM saved_views",
                    [],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?,
        };
        let view = SavedView {
            id: view_id,
            title: title.trim().to_owned(),
            layout: layout.to_owned(),
            cols,
            order_key,
            sections,
        };
        validate_saved_view(&view)?;
        let sections_json =
            serde_json::to_string(&view.sections).map_err(|error| error.to_string())?;
        if existing_order.is_some() {
            connection.execute(
                "UPDATE saved_views SET title = ?2, layout = ?3, cols = ?4, sections_json = ?5 WHERE id = ?1",
                params![view.id, view.title, view.layout, view.cols, sections_json],
            ).map_err(|error| error.to_string())?;
            return Ok(view);
        }
        connection.execute(
            "INSERT INTO saved_views (id, title, layout, cols, order_key, sections_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![view.id, view.title, view.layout, view.cols, view.order_key, sections_json],
        ).map_err(|error| error.to_string())?;
        Ok(view)
    }

    pub fn move_saved_view(
        &self,
        view_id: &str,
        before_view_id: Option<&str>,
    ) -> Result<Vec<SavedView>, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM saved_views WHERE id = ?1)",
                [view_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Vista não encontrada.".to_owned());
        }
        if let Some(before_id) = before_view_id {
            if before_id == view_id {
                return self.list_saved_views().map_err(|error| error.to_string());
            }
            let before_exists: bool = transaction
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM saved_views WHERE id = ?1)",
                    [before_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if !before_exists {
                return Err("Vista de referência não encontrada.".to_owned());
            }
        }
        let mut ids: Vec<String> = {
            let mut statement = transaction
                .prepare("SELECT id FROM saved_views ORDER BY order_key ASC, id ASC")
                .map_err(|error| error.to_string())?;
            let rows = statement
                .query_map([], |row| row.get(0))
                .map_err(|error| error.to_string())?;
            rows.collect::<rusqlite::Result<Vec<_>>>()
                .map_err(|error| error.to_string())?
        };
        ids.retain(|id| id != view_id);
        let index = match before_view_id {
            Some(before_id) => ids
                .iter()
                .position(|id| id == before_id)
                .ok_or_else(|| "Vista de referência não encontrada.".to_owned())?,
            None => ids.len(),
        };
        ids.insert(index, view_id.to_owned());
        for (position, id) in ids.iter().enumerate() {
            transaction
                .execute(
                    "UPDATE saved_views SET order_key = ?1 WHERE id = ?2",
                    params![position as i64 + 1, id],
                )
                .map_err(|error| error.to_string())?;
        }
        transaction.commit().map_err(|error| error.to_string())?;
        self.list_saved_views().map_err(|error| error.to_string())
    }

    pub fn delete_view(&self, id: &str) -> Result<bool, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute("DELETE FROM saved_views WHERE id = ?1", [id])
            .map_err(|error| error.to_string())?;
        if changed != 1 {
            return Err("Vista não encontrada.".to_owned());
        }
        Ok(true)
    }

    pub fn create_view_task(
        &self,
        view_id: &str,
        section_id: &str,
        title: &str,
        project_id: &str,
        day: &str,
    ) -> Result<MovedViewTask, String> {
        let title = valid_title(title)?;
        valid_day(day)?;
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let mut view = read_saved_views(&transaction)?
            .into_iter()
            .find(|view| view.id == view_id)
            .ok_or("Vista não encontrada.")?;
        let section = view
            .sections
            .iter()
            .find(|section| section.id == section_id)
            .ok_or("Secção não encontrada.")?;
        if !section.project_ids.is_empty() && !section.project_ids.iter().any(|id| id == project_id)
        {
            return Err("O projeto não corresponde aos filtros da secção.".to_owned());
        }
        let project = read_project(&transaction, project_id)?;
        let is_backlog = section.backlog_state == "backlog";
        if is_backlog && !project.is_enable_backlog {
            return Err("O backlog deste projeto está desativado.".to_owned());
        }
        let mut included_tags = Vec::new();
        for id in &section.included_tag_ids {
            let exists: bool = transaction
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
                    [id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if !exists {
                return Err("Cria primeiro as etiquetas em falta nesta secção.".to_owned());
            }
            included_tags.push(id.clone());
        }
        let created = now_ms()?;
        let task_id = Uuid::now_v7().to_string();
        let is_done = section.task_done_state == "done";
        let due_day = (section.scheduled_state == "scheduled").then_some(day);
        let next_order: i64 = transaction
            .query_row(
                "SELECT COALESCE(MAX(order_key), 0) + 1 FROM tasks",
                [],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        transaction.execute(
            "INSERT INTO tasks (id, title, created, is_done, done_on, order_key, project_id, is_backlog, due_day)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![task_id, title, created, is_done, is_done.then_some(created), next_order, project_id, is_backlog, due_day],
        ).map_err(|error| error.to_string())?;
        for tag_id in included_tags {
            transaction
                .execute(
                    "INSERT INTO task_tags (task_id, tag_id) VALUES (?1, ?2)",
                    params![task_id, tag_id],
                )
                .map_err(|error| error.to_string())?;
        }
        view.sections
            .iter_mut()
            .find(|section| section.id == section_id)
            .unwrap()
            .task_order
            .push(task_id.clone());
        validate_saved_view(&view)?;
        let json = serde_json::to_string(&view.sections).map_err(|error| error.to_string())?;
        transaction
            .execute(
                "UPDATE saved_views SET sections_json = ?2 WHERE id = ?1",
                params![view_id, json],
            )
            .map_err(|error| error.to_string())?;
        let task = read_task(&transaction, &task_id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(MovedViewTask { view, task })
    }

    #[cfg(test)]
    pub fn set_view_task_done(
        &self,
        view_id: &str,
        task_id: &str,
        is_done: bool,
    ) -> Result<MovedViewTask, String> {
        let day = chrono::Local::now().format("%Y-%m-%d").to_string();
        self.set_view_task_done_on_day(view_id, task_id, is_done, &day)
    }

    pub fn set_view_task_done_on_day(
        &self,
        view_id: &str,
        task_id: &str,
        is_done: bool,
        completion_day: &str,
    ) -> Result<MovedViewTask, String> {
        valid_day(completion_day)?;
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let mut view = read_saved_views(&transaction)?
            .into_iter()
            .find(|view| view.id == view_id)
            .ok_or("Vista não encontrada.")?;
        let was_done = read_task(&transaction, task_id)?.is_done;
        let done_on = if is_done { Some(now_ms()?) } else { None };
        let changed = transaction
            .execute(
                "UPDATE tasks SET is_done = ?1, done_on = ?2 WHERE id = ?3 AND deleted_at IS NULL AND archived_day IS NULL",
                params![is_done, done_on, task_id],
            )
            .map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        if is_done && !was_done {
            create_next_repeat_task(&transaction, task_id, completion_day)?;
        }
        if view
            .sections
            .iter()
            .any(|section| section.task_done_state != "all")
        {
            for section in &mut view.sections {
                section.assigned_task_ids.retain(|id| id != task_id);
                section.task_order.retain(|id| id != task_id);
            }
            validate_saved_view(&view)?;
            let json = serde_json::to_string(&view.sections).map_err(|error| error.to_string())?;
            transaction
                .execute(
                    "UPDATE saved_views SET sections_json = ?2 WHERE id = ?1",
                    params![view_id, json],
                )
                .map_err(|error| error.to_string())?;
        }
        let task = read_task(&transaction, task_id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(MovedViewTask { view, task })
    }

    #[cfg(test)]
    pub fn move_view_task(
        &self,
        view_id: &str,
        task_id: &str,
        section_id: &str,
        task_order: Vec<String>,
        tag_ids: Option<Vec<String>>,
    ) -> Result<MovedViewTask, String> {
        self.move_view_task_with_done(view_id, task_id, section_id, task_order, tag_ids, None)
    }

    #[cfg(test)]
    pub fn move_view_task_with_done(
        &self,
        view_id: &str,
        task_id: &str,
        section_id: &str,
        task_order: Vec<String>,
        tag_ids: Option<Vec<String>>,
        is_done: Option<bool>,
    ) -> Result<MovedViewTask, String> {
        let day = chrono::Local::now().format("%Y-%m-%d").to_string();
        self.move_view_task_with_done_on_day(
            view_id, task_id, section_id, task_order, tag_ids, is_done, &day,
        )
    }

    pub fn move_view_task_with_done_on_day(
        &self,
        view_id: &str,
        task_id: &str,
        section_id: &str,
        task_order: Vec<String>,
        tag_ids: Option<Vec<String>>,
        is_done: Option<bool>,
        completion_day: &str,
    ) -> Result<MovedViewTask, String> {
        valid_day(completion_day)?;
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let mut view = read_saved_views(&transaction)?
            .into_iter()
            .find(|view| view.id == view_id)
            .ok_or("Vista não encontrada.")?;
        let live: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND deleted_at IS NULL AND archived_day IS NULL)",
                [task_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !live {
            return Err("Tarefa não encontrada.".to_owned());
        }
        let task = read_task(&transaction, task_id)?;
        if view.layout != "board" || !view.sections.iter().any(|section| section.id == section_id) {
            return Err("Coluna não encontrada.".to_owned());
        }
        if task_order.len() > 2000 || !task_order.iter().any(|id| id == task_id) {
            return Err("Ordem da coluna inválida.".to_owned());
        }
        let mut unique = HashSet::new();
        if task_order.iter().any(|id| !unique.insert(id)) {
            return Err("Ordem da coluna inválida.".to_owned());
        }
        for id in &task_order {
            let exists: bool = transaction
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND deleted_at IS NULL)",
                    [id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if !exists {
                return Err("A ordem contém uma tarefa inexistente.".to_owned());
            }
        }
        let destination = view
            .sections
            .iter()
            .find(|section| section.id == section_id)
            .unwrap();
        if destination.is_parent_tasks_only && task.parent_id.is_some() {
            return Err("Esta coluna aceita apenas tarefas principais.".to_owned());
        }
        if let Some(done) = is_done {
            if (destination.task_done_state == "done" && !done)
                || (destination.task_done_state == "open" && done)
            {
                return Err("O estado não corresponde à coluna.".to_owned());
            }
            transaction
                .execute(
                    "UPDATE tasks SET is_done = ?1, done_on = ?2 WHERE id = ?3",
                    params![done, if done { Some(now_ms()?) } else { None }, task_id],
                )
                .map_err(|error| error.to_string())?;
        }
        if let Some(tag_ids) = &tag_ids {
            let scheduled = task.due_day.is_some() || task.due_with_time.is_some();
            if (!destination.project_ids.is_empty()
                && !destination.project_ids.contains(&task.project_id))
                || (destination.task_done_state == "done" && !is_done.unwrap_or(task.is_done))
                || (destination.task_done_state == "open" && is_done.unwrap_or(task.is_done))
                || (destination.scheduled_state == "scheduled" && !scheduled)
                || (destination.scheduled_state == "unscheduled" && scheduled)
                || (destination.backlog_state == "backlog" && !task.is_backlog)
                || (destination.backlog_state == "normal" && task.is_backlog)
            {
                return Err("A tarefa não corresponde aos filtros da coluna.".to_owned());
            }
            let mut unique_tags = HashSet::new();
            if tag_ids.iter().any(|id| !unique_tags.insert(id)) {
                return Err("Etiquetas repetidas.".to_owned());
            }
            for id in tag_ids {
                let exists: bool = transaction
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM tags WHERE id = ?1)",
                        [id],
                        |row| row.get(0),
                    )
                    .map_err(|error| error.to_string())?;
                if !exists {
                    return Err("Etiqueta não encontrada.".to_owned());
                }
            }
            if !destination
                .included_tag_ids
                .iter()
                .all(|id| unique_tags.contains(id))
                || destination
                    .excluded_tag_ids
                    .iter()
                    .any(|id| unique_tags.contains(id))
            {
                return Err("A tarefa não corresponde às regras da coluna.".to_owned());
            }
            transaction
                .execute("DELETE FROM task_tags WHERE task_id = ?1", [task_id])
                .map_err(|error| error.to_string())?;
            for id in tag_ids {
                transaction
                    .execute(
                        "INSERT INTO task_tags (task_id, tag_id) VALUES (?1, ?2)",
                        params![task_id, id],
                    )
                    .map_err(|error| error.to_string())?;
            }
        }
        for section in &mut view.sections {
            section.assigned_task_ids.retain(|id| id != task_id);
            section.task_order.retain(|id| id != task_id);
        }
        let destination = view
            .sections
            .iter_mut()
            .find(|section| section.id == section_id)
            .unwrap();
        let mut task_order = task_order;
        for id in &destination.assigned_task_ids {
            if !task_order.contains(id) {
                task_order.push(id.clone());
            }
        }
        destination.task_order = task_order;
        if tag_ids.is_none() {
            destination.assigned_task_ids.push(task_id.to_owned());
        }
        validate_saved_view(&view)?;
        if is_done == Some(true) && !task.is_done {
            create_next_repeat_task(&transaction, task_id, completion_day)?;
        }
        let json = serde_json::to_string(&view.sections).map_err(|error| error.to_string())?;
        transaction
            .execute(
                "UPDATE saved_views SET sections_json = ?2 WHERE id = ?1",
                params![view_id, json],
            )
            .map_err(|error| error.to_string())?;
        let task = read_task(&transaction, task_id)?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(MovedViewTask { view, task })
    }
}

pub(super) fn validate_saved_view(view: &SavedView) -> Result<(), String> {
    if view.id.trim().is_empty() || view.title.trim().is_empty() || view.title.chars().count() > 120
    {
        return Err("Título da vista inválido.".to_owned());
    }
    if view.layout != "list" && view.layout != "board" {
        return Err("Disposição da vista inválida.".to_owned());
    }
    if !(2..=4).contains(&view.cols) {
        return Err("Número de colunas inválido.".to_owned());
    }
    if view.sections.is_empty() || view.sections.len() > 20 {
        return Err("A vista precisa de 1 a 20 secções.".to_owned());
    }
    let mut ids = HashSet::new();
    let mut assigned = HashSet::new();
    for section in &view.sections {
        if section.id.trim().is_empty()
            || !ids.insert(&section.id)
            || section.title.trim().is_empty()
            || section.title.chars().count() > 120
        {
            return Err("Secção da vista inválida.".to_owned());
        }
        if section.included_tag_ids.len() > 50 || section.excluded_tag_ids.len() > 50 {
            return Err("Demasiadas tags numa secção.".to_owned());
        }
        if section.assigned_task_ids.len() > 2000 || section.task_order.len() > 2000 {
            return Err("Demasiadas tarefas numa secção.".to_owned());
        }
        if !matches!(section.task_done_state.as_str(), "all" | "done" | "open")
            || !matches!(
                section.scheduled_state.as_str(),
                "all" | "scheduled" | "unscheduled"
            )
            || !matches!(section.backlog_state.as_str(), "all" | "backlog" | "normal")
        {
            return Err("Filtro da secção inválido.".to_owned());
        }
        if section.project_ids.len() > 100
            || section.project_ids.iter().any(|id| id.trim().is_empty())
            || section.project_ids.iter().collect::<HashSet<_>>().len() != section.project_ids.len()
        {
            return Err("Projetos da secção inválidos.".to_owned());
        }
        let order_ids: HashSet<&String> = section.task_order.iter().collect();
        if order_ids.len() != section.task_order.len()
            || section.task_order.iter().any(|id| id.trim().is_empty())
            || section
                .assigned_task_ids
                .iter()
                .any(|id| id.trim().is_empty() || !assigned.insert(id) || !order_ids.contains(id))
        {
            return Err("Ordem da secção inválida.".to_owned());
        }
        let included: HashSet<&String> = section.included_tag_ids.iter().collect();
        let excluded: HashSet<&String> = section.excluded_tag_ids.iter().collect();
        if included.len() != section.included_tag_ids.len()
            || excluded.len() != section.excluded_tag_ids.len()
            || included
                .iter()
                .any(|id| id.trim().is_empty() || excluded.contains(id))
            || excluded.iter().any(|id| id.trim().is_empty())
        {
            return Err("Regras de tags inválidas.".to_owned());
        }
    }
    Ok(())
}

pub(super) fn read_saved_views(connection: &Connection) -> Result<Vec<SavedView>, String> {
    let mut statement = connection.prepare(
        "SELECT id, title, layout, cols, order_key, sections_json FROM saved_views ORDER BY order_key ASC, id ASC",
    ).map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, i64>(4)?,
                row.get::<_, String>(5)?,
            ))
        })
        .map_err(|error| error.to_string())?;
    rows.map(|row| {
        let (id, title, layout, cols, order_key, json) = row.map_err(|error| error.to_string())?;
        let sections =
            serde_json::from_str(&json).map_err(|error| format!("Vista {id}: {error}"))?;
        Ok(SavedView {
            id,
            title,
            layout,
            cols,
            order_key,
            sections,
        })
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
    fn saved_views_validate_persist_and_round_trip_backup() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let section = SavedViewSection {
            id: "s1".into(),
            title: "Prioridade".into(),
            included_tag_ids: vec!["tag-a".into()],
            excluded_tag_ids: vec![],
            is_parent_tasks_only: true,
            assigned_task_ids: vec![],
            task_order: vec![],
            project_ids: vec![INBOX_PROJECT_ID.into()],
            task_done_state: "open".into(),
            scheduled_state: "unscheduled".into(),
            backlog_state: "normal".into(),
        };
        assert!(store
            .save_view(None, "", "list", 3, vec![section.clone()])
            .is_err());
        assert!(store
            .save_view(None, "Vista", "grid", 3, vec![section.clone()])
            .is_err());
        assert!(store
            .save_view(None, "Vista", "board", 1, vec![section.clone()])
            .is_err());
        let mut invalid_filter = section.clone();
        invalid_filter.task_done_state = "maybe".into();
        assert!(store
            .save_view(None, "Vista", "board", 2, vec![invalid_filter])
            .is_err());
        let view = store
            .save_view(None, "Vista", "board", 2, vec![section.clone()])
            .unwrap();
        assert_eq!(store.list_saved_views().unwrap(), vec![view.clone()]);
        assert!(store
            .save_view(Some("missing"), "X", "list", 3, vec![section.clone()])
            .is_err());
        let edited = store
            .save_view(Some(&view.id), "Outra", "list", 4, vec![section])
            .unwrap();
        assert_eq!(edited.cols, 4);
        assert_eq!(edited.id, view.id);
        assert_eq!(edited.order_key, view.order_key);
        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.list_saved_views().unwrap(), vec![edited.clone()]);
        let document = read_backup_document(&reopened.connect().unwrap()).unwrap();
        assert_eq!(document.saved_views, vec![edited.clone()]);
        validate_backup(&document).unwrap();
        let mut legacy_view = serde_json::to_value(&edited).unwrap();
        legacy_view.as_object_mut().unwrap().remove("cols");
        legacy_view["sections"][0]
            .as_object_mut()
            .unwrap()
            .remove("isParentTasksOnly");
        legacy_view["sections"][0]
            .as_object_mut()
            .unwrap()
            .remove("assignedTaskIds");
        legacy_view["sections"][0]
            .as_object_mut()
            .unwrap()
            .remove("taskOrder");
        for field in [
            "projectIds",
            "taskDoneState",
            "scheduledState",
            "backlogState",
        ] {
            legacy_view["sections"][0]
                .as_object_mut()
                .unwrap()
                .remove(field);
        }
        let legacy_view: crate::models::SavedView = serde_json::from_value(legacy_view).unwrap();
        assert_eq!(legacy_view.cols, 3);
        assert!(!legacy_view.sections[0].is_parent_tasks_only);
        assert!(legacy_view.sections[0].assigned_task_ids.is_empty());
        assert!(legacy_view.sections[0].task_order.is_empty());
        assert!(legacy_view.sections[0].project_ids.is_empty());
        assert_eq!(legacy_view.sections[0].task_done_state, "all");
        assert_eq!(legacy_view.sections[0].scheduled_state, "all");
        assert_eq!(legacy_view.sections[0].backlog_state, "all");
        assert!(reopened.delete_view(&edited.id).unwrap());
        assert!(reopened.delete_view(&edited.id).is_err());
        let connection = reopened.connect().unwrap();
        let transaction = connection.unchecked_transaction().unwrap();
        write_backup_document(&transaction, &document).unwrap();
        transaction.commit().unwrap();
        assert_eq!(reopened.list_saved_views().unwrap(), vec![edited]);
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn moving_saved_views_reorders_and_persists() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let section = SavedViewSection {
            id: "s1".into(),
            title: "Todas".into(),
            included_tag_ids: vec![],
            excluded_tag_ids: vec![],
            is_parent_tasks_only: false,
            assigned_task_ids: vec![],
            task_order: vec![],
            project_ids: vec![],
            task_done_state: "all".into(),
            scheduled_state: "all".into(),
            backlog_state: "all".into(),
        };
        let first = store
            .save_view(None, "Primeira", "list", 3, vec![section.clone()])
            .unwrap();
        let second = store
            .save_view(None, "Segunda", "list", 3, vec![section.clone()])
            .unwrap();
        let third = store
            .save_view(None, "Terceira", "list", 3, vec![section.clone()])
            .unwrap();
        let moved = store.move_saved_view(&third.id, Some(&first.id)).unwrap();
        assert_eq!(
            moved
                .iter()
                .map(|view| view.id.as_str())
                .collect::<Vec<_>>(),
            vec![third.id.as_str(), first.id.as_str(), second.id.as_str()]
        );
        let moved = store.move_saved_view(&first.id, None).unwrap();
        assert_eq!(
            moved
                .iter()
                .map(|view| view.id.as_str())
                .collect::<Vec<_>>(),
            vec![third.id.as_str(), second.id.as_str(), first.id.as_str()]
        );
        assert!(store.move_saved_view("missing", None).is_err());
        assert!(store.move_saved_view(&first.id, Some("missing")).is_err());
        let unchanged = store.move_saved_view(&first.id, Some(&first.id)).unwrap();
        assert_eq!(unchanged.len(), 3);
        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened
                .list_saved_views()
                .unwrap()
                .iter()
                .map(|view| view.id.as_str())
                .collect::<Vec<_>>(),
            vec![third.id.as_str(), second.id.as_str(), first.id.as_str()]
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn board_move_persists_manual_assignment_order_and_tag_change_atomically() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let first = store.create("Primeira").unwrap();
        let second = store.create("Segunda").unwrap();
        let tag = store.create_tag("Em curso").unwrap();
        let sections = ["A fazer", "Em curso"]
            .iter()
            .enumerate()
            .map(|(index, title)| SavedViewSection {
                id: format!("s{index}"),
                title: (*title).into(),
                included_tag_ids: if index == 1 {
                    vec![tag.id.clone()]
                } else {
                    vec![]
                },
                excluded_tag_ids: vec![],
                is_parent_tasks_only: false,
                assigned_task_ids: vec![],
                task_order: vec![],
                project_ids: vec![],
                task_done_state: "all".into(),
                scheduled_state: "all".into(),
                backlog_state: "all".into(),
            })
            .collect();
        let view = store
            .save_view(None, "Quadro", "board", 2, sections)
            .unwrap();
        let mut restricted = view.sections.clone();
        restricted[1].project_ids = vec!["other-project".into()];
        let restricted = store
            .save_view(None, "Restrita", "board", 2, restricted)
            .unwrap();
        assert!(store
            .move_view_task(
                &restricted.id,
                &first.id,
                "s1",
                vec![first.id.clone()],
                Some(vec![tag.id.clone()])
            )
            .is_err());
        assert!(store
            .move_view_task(&view.id, &first.id, "missing", vec![first.id.clone()], None)
            .is_err());
        assert!(store
            .move_view_task(
                &view.id,
                &first.id,
                "s1",
                vec![first.id.clone()],
                Some(vec!["missing".into()])
            )
            .is_err());
        assert!(store.list_saved_views().unwrap()[0].sections[1]
            .task_order
            .is_empty());
        assert!(store
            .list_for_project(INBOX_PROJECT_ID)
            .unwrap()
            .iter()
            .find(|task| task.id == first.id)
            .unwrap()
            .tags
            .is_empty());
        let moved = store
            .move_view_task(
                &view.id,
                &first.id,
                "s1",
                vec![first.id.clone(), second.id.clone()],
                None,
            )
            .unwrap();
        assert_eq!(
            moved.view.sections[1].assigned_task_ids,
            vec![first.id.clone()]
        );
        assert!(moved.task.tags.is_empty());
        let manual_backup = read_backup_document(&store.connect().unwrap()).unwrap();
        validate_backup(&manual_backup).unwrap();
        assert_eq!(
            manual_backup.saved_views[0].sections[1].assigned_task_ids,
            vec![first.id.clone()]
        );
        let moved = store
            .move_view_task(
                &view.id,
                &first.id,
                "s1",
                vec![second.id.clone(), first.id.clone()],
                Some(vec![tag.id.clone()]),
            )
            .unwrap();
        assert!(moved.view.sections[1].assigned_task_ids.is_empty());
        assert_eq!(
            moved.view.sections[1].task_order,
            vec![second.id.clone(), first.id.clone()]
        );
        assert_eq!(moved.task.tags[0].id, tag.id);
        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened.list_saved_views().unwrap()[0].sections[1].task_order,
            vec![second.id, first.id]
        );
        let backup = read_backup_document(&reopened.connect().unwrap()).unwrap();
        validate_backup(&backup).unwrap();
        assert_eq!(backup.saved_views[0].sections[1].task_order.len(), 2);
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn view_quick_add_applies_section_rules_and_persists_order_atomically() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Trabalho").unwrap();
        store
            .set_project_backlog_enabled(&project.id, true)
            .unwrap();
        let tag = store.create_tag("Urgente").unwrap();
        let section = SavedViewSection {
            id: "scheduled-done".into(),
            title: "Concluídas".into(),
            included_tag_ids: vec![tag.id.clone()],
            excluded_tag_ids: vec![],
            is_parent_tasks_only: true,
            assigned_task_ids: vec![],
            task_order: vec![],
            project_ids: vec![project.id.clone()],
            task_done_state: "done".into(),
            scheduled_state: "scheduled".into(),
            backlog_state: "backlog".into(),
        };
        let view = store
            .save_view(None, "Teste", "board", 2, vec![section])
            .unwrap();
        assert!(store
            .create_view_task(
                &view.id,
                "scheduled-done",
                "Falha",
                INBOX_PROJECT_ID,
                "2026-12-11"
            )
            .is_err());
        assert!(store
            .create_view_task(
                &view.id,
                "scheduled-done",
                "Falha",
                &project.id,
                "data errada"
            )
            .is_err());
        assert!(store.list_for_project(&project.id).unwrap().is_empty());
        let created = store
            .create_view_task(
                &view.id,
                "scheduled-done",
                "Entrega",
                &project.id,
                "2026-12-11",
            )
            .unwrap();
        assert_eq!(created.task.title, "Entrega");
        assert!(created.task.is_done);
        assert!(created.task.done_on.is_some());
        assert!(created.task.is_backlog);
        assert_eq!(created.task.due_day.as_deref(), Some("2026-12-11"));
        assert_eq!(created.task.tags[0].id, tag.id);
        assert_eq!(
            created.view.sections[0].task_order,
            vec![created.task.id.clone()]
        );
        assert!(created.view.sections[0].assigned_task_ids.is_empty());
        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened.list_saved_views().unwrap()[0].sections[0].task_order,
            vec![created.task.id.clone()]
        );
        assert_eq!(
            reopened.list_for_project(&project.id).unwrap()[0].id,
            created.task.id
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn view_quick_add_rejects_missing_tags_without_creating_a_task() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let section = SavedViewSection {
            id: "missing".into(),
            title: "Sem etiqueta".into(),
            included_tag_ids: vec!["template:important".into()],
            excluded_tag_ids: vec![],
            is_parent_tasks_only: false,
            assigned_task_ids: vec![],
            task_order: vec![],
            project_ids: vec![],
            task_done_state: "all".into(),
            scheduled_state: "all".into(),
            backlog_state: "normal".into(),
        };
        let view = store
            .save_view(None, "Teste", "board", 2, vec![section])
            .unwrap();
        assert!(store
            .create_view_task(
                &view.id,
                "missing",
                "Não criada",
                INBOX_PROJECT_ID,
                "2026-12-11"
            )
            .is_err());
        assert!(store.list_for_project(INBOX_PROJECT_ID).unwrap().is_empty());
        assert!(store.list_saved_views().unwrap()[0].sections[0]
            .task_order
            .is_empty());
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn completing_a_view_card_releases_manual_placement_when_columns_filter_done_state() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Tarefa").unwrap();
        let sections = ["open", "done"]
            .iter()
            .map(|state| SavedViewSection {
                id: (*state).into(),
                title: (*state).into(),
                included_tag_ids: vec![],
                excluded_tag_ids: vec![],
                is_parent_tasks_only: false,
                assigned_task_ids: vec![],
                task_order: vec![],
                project_ids: vec![],
                task_done_state: (*state).into(),
                scheduled_state: "all".into(),
                backlog_state: "all".into(),
            })
            .collect();
        let view = store
            .save_view(None, "Kanban", "board", 2, sections)
            .unwrap();
        let pinned = store
            .move_view_task(&view.id, &task.id, "open", vec![task.id.clone()], None)
            .unwrap();
        assert_eq!(
            pinned.view.sections[0].assigned_task_ids,
            vec![task.id.clone()]
        );
        let completed = store.set_view_task_done(&view.id, &task.id, true).unwrap();
        assert!(completed.task.is_done);
        assert!(completed.view.sections[0].assigned_task_ids.is_empty());
        assert!(completed.view.sections[0].task_order.is_empty());
        let reopened = store.set_view_task_done(&view.id, &task.id, false).unwrap();
        assert!(!reopened.task.is_done);
        assert!(reopened.task.done_on.is_none());
        assert!(store.set_view_task_done(&view.id, "missing", true).is_err());
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn dragging_between_state_columns_updates_completion_and_order_atomically() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store.create("Tarefa").unwrap();
        let sections = ["open", "done"]
            .iter()
            .map(|state| SavedViewSection {
                id: (*state).into(),
                title: (*state).into(),
                included_tag_ids: vec![],
                excluded_tag_ids: vec![],
                is_parent_tasks_only: false,
                assigned_task_ids: vec![],
                task_order: vec![],
                project_ids: vec![],
                task_done_state: (*state).into(),
                scheduled_state: "all".into(),
                backlog_state: "all".into(),
            })
            .collect();
        let view = store
            .save_view(None, "Kanban", "board", 2, sections)
            .unwrap();
        let moved = store
            .move_view_task_with_done(
                &view.id,
                &task.id,
                "done",
                vec![task.id.clone()],
                None,
                Some(true),
            )
            .unwrap();
        assert!(moved.task.is_done);
        assert!(moved.task.done_on.is_some());
        assert_eq!(moved.view.sections[1].task_order, vec![task.id.clone()]);
        assert!(store
            .move_view_task_with_done(
                &view.id,
                &task.id,
                "open",
                vec![task.id.clone()],
                None,
                Some(true)
            )
            .is_err());
        assert!(store.list_for_project(INBOX_PROJECT_ID).unwrap()[0].is_done);
        let reopened = store
            .move_view_task_with_done(
                &view.id,
                &task.id,
                "open",
                vec![task.id.clone()],
                None,
                Some(false),
            )
            .unwrap();
        assert!(!reopened.task.is_done);
        assert!(reopened.task.done_on.is_none());
        drop(store);
        let store = TaskStore::new(path.clone()).unwrap();
        assert!(!store.list_for_project(INBOX_PROJECT_ID).unwrap()[0].is_done);
        cleanup(&path);
    }
    #[test]
    fn completing_repeat_from_view_button_and_drag_creates_next_occurrence() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let a = store.create("Botão").unwrap();
        let b = store.create("Arrasto").unwrap();
        let day = chrono::Local::now().format("%Y-%m-%d").to_string();
        for id in [&a.id, &b.id] {
            store
                .save_repeat_rule(id, &day, "DAILY", 1, vec![], None, false)
                .unwrap();
        }
        let section = SavedViewSection {
            id: "done".into(),
            title: "Concluído".into(),
            included_tag_ids: vec![],
            excluded_tag_ids: vec![],
            is_parent_tasks_only: false,
            assigned_task_ids: vec![],
            task_order: vec![],
            project_ids: vec![],
            task_done_state: "done".into(),
            scheduled_state: "all".into(),
            backlog_state: "all".into(),
        };
        let view = store
            .save_view(None, "Quadro", "board", 2, vec![section])
            .unwrap();
        store
            .set_view_task_done_on_day(&view.id, &a.id, true, &day)
            .unwrap();
        store
            .move_view_task_with_done_on_day(
                &view.id,
                &b.id,
                "done",
                vec![b.id.clone()],
                None,
                Some(true),
                &day,
            )
            .unwrap();
        let tasks = store.list_for_project(INBOX_PROJECT_ID).unwrap();
        assert_eq!(tasks.len(), 4);
        assert_eq!(tasks.iter().filter(|task| !task.is_done).count(), 2);
        drop(store);
        cleanup(&path);
    }
}
