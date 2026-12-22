use super::tasks::ensure_changed;
use super::time::read_timer;
use super::TaskStore;
use crate::db::now_ms;
use crate::models::*;
use crate::validation::*;
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

impl TaskStore {
    pub fn list_projects(&self) -> rusqlite::Result<Vec<Project>> {
        let connection = self.connect()?;
        let mut statement = connection.prepare(
            "SELECT id, title, is_enable_backlog, is_hidden_from_menu, folder_id, icon, color FROM projects WHERE is_archived = 0 ORDER BY order_key ASC, id ASC",
        )?;
        let rows = statement.query_map([], |row| {
            Ok(Project {
                id: row.get(0)?,
                title: row.get(1)?,
                is_enable_backlog: row.get(2)?,
                is_hidden_from_menu: row.get(3)?,
                folder_id: row.get(4)?,
                icon: row.get(5)?,
                color: row.get(6)?,
            })
        })?;
        rows.collect()
    }

    pub fn list_archived_projects(&self) -> rusqlite::Result<Vec<Project>> {
        let connection = self.connect()?;
        let mut statement = connection.prepare(
            "SELECT id, title, is_enable_backlog, is_hidden_from_menu, folder_id, icon, color FROM projects WHERE is_archived = 1 ORDER BY title COLLATE NOCASE ASC, id ASC",
        )?;
        let rows = statement.query_map([], |row| {
            Ok(Project {
                id: row.get(0)?,
                title: row.get(1)?,
                is_enable_backlog: row.get(2)?,
                is_hidden_from_menu: row.get(3)?,
                folder_id: row.get(4)?,
                icon: row.get(5)?,
                color: row.get(6)?,
            })
        })?;
        rows.collect()
    }

    pub fn project_details(&self, project_id: &str) -> Result<ProjectDetails, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection.query_row(
            "SELECT p.id, p.is_completed, p.is_archived, p.completed_at, p.icon, p.color, p.notes,
              (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL),
              (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL AND t.is_done = 1),
              (SELECT COALESCE(SUM(t.time_spent), 0) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL)
             FROM projects p WHERE p.id = ?1",
            [project_id],
            |row| Ok(ProjectDetails {
                id: row.get(0)?, is_completed: row.get(1)?, is_archived: row.get(2)?,
                completed_at: row.get(3)?, icon: row.get(4)?, color: row.get(5)?,
                notes: row.get(6)?, task_count: row.get(7)?, done_count: row.get(8)?,
                time_spent: row.get(9)?,
            }),
        ).map_err(|error| error.to_string())
    }

    pub fn project_history(&self, project_id: &str) -> Result<Vec<ProjectHistoryEntry>, String> {
        self.project_details(project_id)?;
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection
            .prepare(
                "SELECT tt.day, SUM(tt.ms), COUNT(DISTINCT tt.task_id)
             FROM task_time tt JOIN tasks t ON t.id = tt.task_id
             WHERE t.project_id = ?1 GROUP BY tt.day ORDER BY tt.day DESC LIMIT 10000",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([project_id], |row| {
                Ok(ProjectHistoryEntry {
                    day: row.get(0)?,
                    ms: row.get(1)?,
                    task_count: row.get(2)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())
    }

    pub fn update_project_details(
        &self,
        project_id: &str,
        icon: Option<&str>,
        color: Option<&str>,
        notes: &str,
    ) -> Result<ProjectDetails, String> {
        if project_id == INBOX_PROJECT_ID {
            return Err("A Inbox não tem configurações de projeto.".into());
        }
        if icon.is_some_and(|value| value.chars().count() > 80)
            || color.is_some_and(|value| !valid_hex_color(value))
            || notes.chars().count() > 20_000
        {
            return Err("Configurações de projeto inválidas.".into());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection.execute(
            "UPDATE projects SET icon = ?1, color = ?2, notes = ?3 WHERE id = ?4 AND is_archived = 0",
            params![icon.filter(|value| !value.is_empty()), color, notes, project_id],
        ).map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        self.project_details(project_id)
    }

    pub fn set_project_status(
        &self,
        project_id: &str,
        is_completed: bool,
        is_archived: bool,
    ) -> Result<ProjectDetails, String> {
        if project_id == INBOX_PROJECT_ID {
            return Err("A Inbox não pode ser concluída ou arquivada.".into());
        }
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let changed = transaction.execute(
            "UPDATE projects SET is_completed = ?1, is_archived = ?2,
             completed_at = CASE WHEN ?1 = 0 THEN NULL WHEN is_completed = 0 THEN ?3 ELSE completed_at END
             WHERE id = ?4",
            params![is_completed, is_archived, now_ms()?, project_id],
        ).map_err(|error| error.to_string())?;
        ensure_changed(changed)?;
        if is_archived {
            transaction.execute("UPDATE app_state SET value = ?1 WHERE key = 'active_project_id' AND value = ?2", params![INBOX_PROJECT_ID, project_id]).map_err(|error| error.to_string())?;
        }
        transaction.commit().map_err(|error| error.to_string())?;
        self.project_details(project_id)
    }

    pub fn list_project_folders(&self) -> rusqlite::Result<Vec<ProjectFolder>> {
        let connection = self.connect()?;
        let mut statement = connection.prepare(
            "SELECT id, title, order_key, parent_id, color FROM project_folders
             ORDER BY order_key ASC, id ASC",
        )?;
        let rows = statement.query_map([], |row| {
            Ok(ProjectFolder {
                id: row.get(0)?,
                title: row.get(1)?,
                order_key: row.get(2)?,
                parent_id: row.get(3)?,
                color: row.get(4)?,
            })
        })?;
        rows.collect()
    }

    pub fn create_project_folder(
        &self,
        title: &str,
        parent_id: Option<&str>,
        color: Option<&str>,
    ) -> Result<ProjectFolder, String> {
        let title = title.trim();
        if title.is_empty() {
            return Err("A pasta precisa de um nome.".to_owned());
        }
        let color = color.filter(|value| !value.is_empty());
        if color.is_some_and(|value| !valid_hex_color(value)) {
            return Err("Cor da pasta inválida.".to_owned());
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
            color: color.map(str::to_owned),
        };
        transaction
            .execute(
                "INSERT INTO project_folders (id, title, order_key, parent_id, color)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    folder.id,
                    folder.title,
                    folder.order_key,
                    folder.parent_id,
                    folder.color
                ],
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

    pub fn update_project_folder(
        &self,
        folder_id: &str,
        title: &str,
        color: Option<&str>,
    ) -> Result<ProjectFolder, String> {
        let title = title.trim();
        if title.is_empty() {
            return Err("A pasta precisa de um nome.".to_owned());
        }
        let color = color.filter(|value| !value.is_empty());
        if color.is_some_and(|value| !valid_hex_color(value)) {
            return Err("Cor da pasta inválida.".to_owned());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE project_folders SET title = ?2, color = ?3 WHERE id = ?1",
                params![folder_id, title, color],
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

    pub fn move_project_folder(
        &self,
        folder_id: &str,
        parent_id: Option<&str>,
        before_folder_id: Option<&str>,
    ) -> Result<Vec<ProjectFolder>, String> {
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let tx = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let exists: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM project_folders WHERE id = ?1)",
                [folder_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Pasta não encontrada.".to_owned());
        }
        let mut cursor = parent_id.map(str::to_owned);
        while let Some(id) = cursor {
            if id == folder_id {
                return Err(
                    "Uma pasta não pode ficar dentro de si própria ou de uma subpasta.".to_owned(),
                );
            }
            cursor = tx
                .query_row(
                    "SELECT parent_id FROM project_folders WHERE id = ?1",
                    [&id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|error| error.to_string())?
                .ok_or_else(|| "Pasta de destino não encontrada.".to_owned())?;
        }
        if let Some(before_id) = before_folder_id {
            let before_parent: Option<Option<String>> = tx
                .query_row(
                    "SELECT parent_id FROM project_folders WHERE id = ?1",
                    [before_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|error| error.to_string())?;
            if before_parent.as_ref().map(|value| value.as_deref()) != Some(parent_id) {
                return Err("A pasta de referência não está no destino.".to_owned());
            }
            if before_id == folder_id {
                return self
                    .list_project_folders()
                    .map_err(|error| error.to_string());
            }
        }
        tx.execute(
            "UPDATE project_folders SET parent_id = ?1 WHERE id = ?2",
            params![parent_id, folder_id],
        )
        .map_err(|error| error.to_string())?;
        let mut ids: Vec<String> = {
            let mut statement = tx.prepare("SELECT id FROM project_folders WHERE parent_id IS ?1 ORDER BY order_key ASC, id ASC")
                .map_err(|error| error.to_string())?;
            let rows = statement
                .query_map([parent_id], |row| row.get(0))
                .map_err(|error| error.to_string())?;
            rows.collect::<rusqlite::Result<Vec<_>>>()
                .map_err(|error| error.to_string())?
        };
        ids.retain(|id| id != folder_id);
        let index = if let Some(before_id) = before_folder_id {
            ids.iter()
                .position(|id| id == before_id)
                .ok_or_else(|| "Pasta de referência não encontrada.".to_owned())?
        } else {
            ids.len()
        };
        ids.insert(index, folder_id.to_owned());
        for (index, id) in ids.iter().enumerate() {
            tx.execute(
                "UPDATE project_folders SET order_key = ?1 WHERE id = ?2",
                params![index as i64 + 1, id],
            )
            .map_err(|error| error.to_string())?;
        }
        tx.commit().map_err(|error| error.to_string())?;
        self.list_project_folders()
            .map_err(|error| error.to_string())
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
            icon: None,
            color: None,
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

    pub fn delete_project(&self, project_id: &str) -> Result<bool, String> {
        if project_id == INBOX_PROJECT_ID {
            return Err("A Inbox não pode ser eliminada.".to_owned());
        }
        let mut connection = self.connect().map_err(|error| error.to_string())?;
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        let exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
                [project_id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !exists {
            return Err("Projeto não encontrado.".to_owned());
        }

        if let Some(timer) = read_timer(&transaction)? {
            let timer_in_project: bool = transaction
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND project_id = ?2)",
                    params![timer.task_id, project_id],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if timer_in_project {
                transaction
                    .execute("DELETE FROM app_state WHERE key = 'active_timer'", [])
                    .map_err(|error| error.to_string())?;
            }
        }
        transaction
            .execute("DELETE FROM tasks WHERE project_id = ?1", [project_id])
            .map_err(|error| error.to_string())?;
        transaction
            .execute(
                "UPDATE app_state SET value = ?1 WHERE key = 'active_project_id' AND value = ?2",
                params![INBOX_PROJECT_ID, project_id],
            )
            .map_err(|error| error.to_string())?;
        transaction
            .execute("DELETE FROM projects WHERE id = ?1", [project_id])
            .map_err(|error| error.to_string())?;
        transaction.commit().map_err(|error| error.to_string())?;
        Ok(true)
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
}

pub(super) fn read_project_folder(
    connection: &Connection,
    id: &str,
) -> Result<ProjectFolder, String> {
    connection
        .query_row(
            "SELECT id, title, order_key, parent_id, color FROM project_folders WHERE id = ?1",
            [id],
            |row| {
                Ok(ProjectFolder {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    order_key: row.get(2)?,
                    parent_id: row.get(3)?,
                    color: row.get(4)?,
                })
            },
        )
        .map_err(|error| error.to_string())
}

pub(super) fn read_project(connection: &Connection, id: &str) -> Result<Project, String> {
    connection
        .query_row(
            "SELECT id, title, is_enable_backlog, is_hidden_from_menu, folder_id, icon, color FROM projects WHERE id = ?1",
            [id],
            |row| {
                Ok(Project {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    is_enable_backlog: row.get(2)?,
                    is_hidden_from_menu: row.get(3)?,
                    folder_id: row.get(4)?,
                    icon: row.get(5)?,
                    color: row.get(6)?,
                })
            },
        )
        .map_err(|error| error.to_string())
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
    fn deleting_project_removes_its_tasks_and_resets_active_context() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Trabalho").unwrap();
        let parent = store.create_in_project("Principal", &project.id).unwrap();
        let child = store.create_subtask(&parent.id, "Filha").unwrap();
        let other = store.create("Fica na Inbox").unwrap();
        store.set_active_project_id(&project.id).unwrap();
        store
            .set_task_deadline(&parent.id, Some("2026-12-22"))
            .unwrap();
        store
            .add_task_attachment(&parent.id, "nota.txt", "text/plain", b"nota".to_vec())
            .unwrap();
        store.start_timer(&child.id, "2026-12-21").unwrap();

        assert!(store.delete_project(INBOX_PROJECT_ID).is_err());
        assert!(store.delete_project("missing").is_err());
        assert!(store.delete_project(&project.id).unwrap());
        assert_eq!(store.active_project_id().unwrap(), INBOX_PROJECT_ID);
        assert!(store.active_timer().unwrap().is_none());
        assert!(!store
            .list_projects()
            .unwrap()
            .iter()
            .any(|item| item.id == project.id));
        assert_eq!(
            store.list_for_project(INBOX_PROJECT_ID).unwrap(),
            vec![other.clone()]
        );
        let connection = store.connect().unwrap();
        let remaining: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM tasks WHERE project_id = ?1",
                [&project.id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(remaining, 0);
        let related: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM task_deadlines WHERE task_id = ?1",
                [&parent.id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(related, 0);
        let related: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM task_attachments WHERE task_id = ?1",
                [&parent.id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(related, 0);
        let violations: i64 = connection
            .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(violations, 0);
        drop(connection);
        let unrelated = store.create_project("Outro").unwrap();
        store.start_timer(&other.id, "2026-12-21").unwrap();
        store.delete_project(&unrelated.id).unwrap();
        assert_eq!(store.active_timer().unwrap().unwrap().task_id, other.id);
        store.stop_timer("2026-12-21", None).unwrap();
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.active_project_id().unwrap(), INBOX_PROJECT_ID);
        assert_eq!(reopened.list_projects().unwrap().len(), 1);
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
        let root = store
            .create_project_folder("Trabalho", None, Some("#b967d3"))
            .unwrap();
        let child = store
            .create_project_folder("2026", Some(&root.id), None)
            .unwrap();
        assert_eq!(root.color.as_deref(), Some("#b967d3"));
        assert_eq!(child.parent_id.as_deref(), Some(root.id.as_str()));
        assert_eq!(
            store
                .rename_project_folder(&child.id, "Este ano")
                .unwrap()
                .title,
            "Este ano"
        );
        let updated = store
            .update_project_folder(&child.id, "Este ano", Some("#7fb2ff"))
            .unwrap();
        assert_eq!(updated.color.as_deref(), Some("#7fb2ff"));
        assert!(store
            .update_project_folder(&child.id, "Este ano", Some("azul"))
            .is_err());
        assert!(store
            .create_project_folder("Cor inválida", None, Some("#12345"))
            .is_err());
        let project = store.create_project("Casa").unwrap();
        assert_eq!(project.folder_id, None);
        let moved = store
            .set_project_folder(&project.id, Some(&child.id))
            .unwrap();
        assert_eq!(moved.folder_id.as_deref(), Some(child.id.as_str()));
        assert!(store
            .set_project_folder(&project.id, Some("missing"))
            .is_err());
        assert!(store.create_project_folder("   ", None, None).is_err());
        assert!(store
            .create_project_folder("X", Some("missing"), None)
            .is_err());
        drop(store);

        let reopened = TaskStore::new(path.clone()).unwrap();
        let folders = reopened.list_project_folders().unwrap();
        assert_eq!(folders.len(), 2);
        assert_eq!(
            folders
                .iter()
                .find(|folder| folder.id == root.id)
                .unwrap()
                .color
                .as_deref(),
            Some("#b967d3")
        );
        assert_eq!(
            folders
                .iter()
                .find(|folder| folder.id == child.id)
                .unwrap()
                .color
                .as_deref(),
            Some("#7fb2ff")
        );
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
    fn project_lifecycle_and_daily_data_survive_restart_and_backup() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Entrega").unwrap();
        let task = store.create_in_project("Tarefa", &project.id).unwrap();
        store.set_due_day(&task.id, Some("2026-12-11")).unwrap();
        let details = store
            .update_project_details(&project.id, Some("work"), Some("#123abc"), "Notas")
            .unwrap();
        assert_eq!(details.task_count, 1);
        assert_eq!(details.icon.as_deref(), Some("work"));
        assert!(store
            .update_project_details(&project.id, None, Some("red"), "")
            .is_err());
        let finished = store.set_project_status(&project.id, true, true).unwrap();
        assert!(finished.is_completed && finished.is_archived);
        assert!(!store
            .list_projects()
            .unwrap()
            .iter()
            .any(|item| item.id == project.id));
        assert!(store
            .list_archived_projects()
            .unwrap()
            .iter()
            .any(|item| item.id == project.id));
        assert_eq!(store.list_for_project(&project.id).unwrap()[0].id, task.id);
        assert!(store.list_for_today("2026-12-11", 0, 1).unwrap().is_empty());
        assert!(store
            .search_tasks("Tarefa", false)
            .unwrap()
            .results
            .is_empty());
        let habit = store
            .save_habit(None, "Caminhar", "directions_walk", 2, true, vec![1, 3, 5])
            .unwrap();
        assert!(store
            .save_habit(None, "Erro", "", 0, true, vec![1])
            .is_err());
        store.set_habit_day(&habit.id, "2026-12-11", 2).unwrap();
        let review = store
            .save_day_review("2026-12-11", Some(4), Some(3), "Bom dia", Some(420))
            .unwrap();
        assert!(review.finished_at > 0);
        assert!(store
            .save_day_review("2026-12-11", Some(6), None, "", None)
            .is_err());
        let backup = read_backup_document(&store.connect().unwrap()).unwrap();
        assert_eq!(backup.habits.len(), 1);
        assert_eq!(backup.habit_entries.len(), 1);
        assert_eq!(backup.day_reviews.len(), 1);
        validate_backup(&backup).unwrap();
        drop(store);
        let store = TaskStore::new(path.clone()).unwrap();
        assert_eq!(store.project_details(&project.id).unwrap().notes, "Notas");
        assert_eq!(store.list_habits().unwrap()[0].id, habit.id);
        assert_eq!(
            store
                .list_habit_entries("2026-12-11", "2026-12-11")
                .unwrap()[0]
                .value,
            2
        );
        assert_eq!(
            store
                .get_day_review("2026-12-11")
                .unwrap()
                .unwrap()
                .reflection,
            "Bom dia"
        );
        let mut connection = store.connect().unwrap();
        let transaction = connection.transaction().unwrap();
        write_backup_document(&transaction, &backup).unwrap();
        transaction.commit().unwrap();
        assert!(store.project_details(&project.id).unwrap().is_archived);
        assert_eq!(store.list_habits().unwrap().len(), 1);
        assert_eq!(
            store.get_day_review("2026-12-11").unwrap().unwrap().energy,
            Some(3)
        );
        drop(store);
        cleanup(&path);
    }
    #[test]
    fn folders_move_between_parents_and_reject_cycles() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let first = store.create_project_folder("A", None, None).unwrap();
        let second = store.create_project_folder("B", None, None).unwrap();
        let child = store
            .create_project_folder("C", Some(&first.id), None)
            .unwrap();
        assert!(store
            .move_project_folder(&first.id, Some(&child.id), None)
            .is_err());
        assert!(store
            .move_project_folder(&first.id, Some(&first.id), None)
            .is_err());
        assert!(store
            .move_project_folder(&child.id, Some("missing"), None)
            .is_err());
        let moved = store
            .move_project_folder(&child.id, None, Some(&second.id))
            .unwrap();
        assert_eq!(
            moved
                .iter()
                .find(|folder| folder.id == child.id)
                .unwrap()
                .parent_id,
            None
        );
        let roots: Vec<&str> = moved
            .iter()
            .filter(|folder| folder.parent_id.is_none())
            .map(|folder| folder.title.as_str())
            .collect();
        assert_eq!(roots, vec!["A", "C", "B"]);
        let moved = store
            .move_project_folder(&first.id, Some(&second.id), None)
            .unwrap();
        assert_eq!(
            moved
                .iter()
                .find(|folder| folder.id == first.id)
                .unwrap()
                .parent_id
                .as_deref(),
            Some(second.id.as_str())
        );
        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened
                .list_project_folders()
                .unwrap()
                .iter()
                .find(|folder| folder.id == first.id)
                .unwrap()
                .parent_id
                .as_deref(),
            Some(second.id.as_str())
        );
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
        let folder = store.create_project_folder("Casa", None, None).unwrap();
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
        let folder_a = store.create_project_folder("A", None, None).unwrap();
        let fourth = store.create_project("Quarto").unwrap();
        let moved = store
            .move_project(&fourth.id, Some(&folder_a.id), None)
            .unwrap();
        assert_eq!(
            moved
                .iter()
                .find(|project| project.id == fourth.id)
                .unwrap()
                .folder_id
                .as_deref(),
            Some(folder_a.id.as_str())
        );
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
    fn archiving_project_hides_it_and_reopening_restores_tasks() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let project = store.create_project("Arquivo").unwrap();
        let task = store
            .create_in_project("Tarefa guardada", &project.id)
            .unwrap();
        store.set_due_day(&task.id, Some("2026-12-11")).unwrap();
        store.set_active_project_id(&project.id).unwrap();
        let archived = store.set_project_status(&project.id, true, true).unwrap();
        assert!(archived.is_completed && archived.is_archived);
        assert!(!store
            .list_projects()
            .unwrap()
            .iter()
            .any(|item| item.id == project.id));
        assert!(store
            .list_archived_projects()
            .unwrap()
            .iter()
            .any(|item| item.id == project.id));
        assert_eq!(store.active_project_id().unwrap(), INBOX_PROJECT_ID);
        assert!(store.list_for_today("2026-12-11", 0, 1).unwrap().is_empty());
        let reopened = store.set_project_status(&project.id, false, false).unwrap();
        assert!(!reopened.is_completed && !reopened.is_archived);
        assert!(store
            .list_projects()
            .unwrap()
            .iter()
            .any(|item| item.id == project.id));
        assert!(store
            .list_for_today("2026-12-11", 0, 1)
            .unwrap()
            .iter()
            .any(|item| item.id == task.id));
        assert_eq!(store.list_for_project(&project.id).unwrap()[0].id, task.id);
        assert!(store
            .set_project_status(INBOX_PROJECT_ID, true, true)
            .is_err());
        drop(store);
        cleanup(&path);
    }
}
