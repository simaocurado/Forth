use super::TaskStore;
use crate::db::now_ms;
use crate::models::*;
use crate::validation::*;
use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

impl TaskStore {
    pub fn idea_text(&self) -> Result<String, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        Ok(connection
            .query_row(
                "SELECT value FROM app_state WHERE key = 'idea_text'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| error.to_string())?
            .unwrap_or_default())
    }

    pub fn save_idea_text(&self, text: &str) -> Result<String, String> {
        if text.len() > 1_000_000 {
            return Err("O texto das ideias excede 1 MB.".into());
        }
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection.execute("INSERT INTO app_state (key, value) VALUES ('idea_text', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [text]).map_err(|error| error.to_string())?;
        Ok(text.to_owned())
    }

    pub fn list_idea_attachments(&self) -> Result<Vec<TaskAttachmentInfo>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection.prepare("SELECT id, name, mime_type, length(bytes), created FROM idea_attachments ORDER BY created DESC, id DESC").map_err(|error| error.to_string())?;
        let attachments = statement
            .query_map([], |row| {
                Ok(TaskAttachmentInfo {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    mime_type: row.get(2)?,
                    size: row.get::<_, i64>(3)? as usize,
                    created: row.get(4)?,
                })
            })
            .map_err(|error| error.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?;
        Ok(attachments)
    }

    pub fn add_idea_attachment(
        &self,
        name: &str,
        mime_type: &str,
        bytes: Vec<u8>,
    ) -> Result<TaskAttachmentInfo, String> {
        let name = name.trim();
        if name.is_empty()
            || name.len() > 255
            || name.contains('/')
            || name.contains('\\')
            || bytes.is_empty()
            || bytes.len() > 5_000_000
        {
            return Err("Anexo inválido. Escolhe um ficheiro até 5 MB.".into());
        }
        let info = TaskAttachmentInfo {
            id: Uuid::now_v7().to_string(),
            name: name.into(),
            mime_type: mime_type.chars().take(100).collect(),
            size: bytes.len(),
            created: now_ms()?,
        };
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection.execute("INSERT INTO idea_attachments (id, name, mime_type, bytes, created) VALUES (?1, ?2, ?3, ?4, ?5)", params![info.id, info.name, info.mime_type, bytes, info.created]).map_err(|error| error.to_string())?;
        Ok(info)
    }

    pub fn read_idea_attachment(&self, id: &str) -> Result<IdeaAttachment, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection
            .query_row(
                "SELECT id, note_id, name, mime_type, bytes, created FROM idea_attachments WHERE id = ?1",
                [id],
                |row| {
                    Ok(IdeaAttachment {
                        id: row.get(0)?,
                        note_id: row.get(1)?,
                        name: row.get(2)?,
                        mime_type: row.get(3)?,
                        bytes: row.get(4)?,
                        created: row.get(5)?,
                    })
                },
            )
            .map_err(|error| error.to_string())
    }

    pub fn delete_idea_attachment(&self, id: &str) -> Result<bool, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection
            .execute("DELETE FROM idea_attachments WHERE id = ?1", [id])
            .map(|count| count > 0)
            .map_err(|error| error.to_string())
    }

    pub fn list_calendar_blocks(&self) -> Result<Vec<CalendarBlock>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection.prepare("SELECT id, title, day, weekday, start_minute, end_minute, source, external_uid FROM calendar_blocks ORDER BY start_minute, title").map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(CalendarBlock {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    day: row.get(2)?,
                    weekday: row.get(3)?,
                    start_minute: row.get(4)?,
                    end_minute: row.get(5)?,
                    source: row.get(6)?,
                    external_uid: row.get(7)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())
    }

    pub fn save_calendar_block(
        &self,
        id: Option<&str>,
        title: &str,
        day: Option<&str>,
        weekday: Option<i64>,
        start_minute: i64,
        end_minute: i64,
    ) -> Result<CalendarBlock, String> {
        validate_calendar_block(title, day, weekday, start_minute, end_minute)?;
        let connection = self.connect().map_err(|error| error.to_string())?;
        let id = id
            .map(str::to_owned)
            .unwrap_or_else(|| Uuid::now_v7().to_string());
        if id.trim().is_empty() {
            return Err("Bloco inválido.".into());
        }
        if connection
            .query_row(
                "SELECT source FROM calendar_blocks WHERE id = ?1",
                [&id],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(|error| error.to_string())?
            .is_some_and(|source| source != "local")
        {
            return Err("Só blocos locais podem ser editados.".into());
        }
        if connection.execute(
            "INSERT INTO calendar_blocks (id, title, day, weekday, start_minute, end_minute, source)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'local')
             ON CONFLICT(id) DO UPDATE SET title = excluded.title, day = excluded.day, weekday = excluded.weekday, start_minute = excluded.start_minute, end_minute = excluded.end_minute",
            params![id, title.trim(), day, weekday, start_minute, end_minute],
        ).map_err(|error| error.to_string())? == 0 { return Err("Não foi possível guardar o bloco.".into()); }
        Ok(CalendarBlock {
            id,
            title: title.trim().to_owned(),
            day: day.map(str::to_owned),
            weekday,
            start_minute,
            end_minute,
            source: "local".into(),
            external_uid: None,
        })
    }

    pub fn delete_calendar_block(&self, id: &str) -> Result<bool, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "DELETE FROM calendar_blocks WHERE id = ?1 AND source = 'local'",
                [id],
            )
            .map_err(|error| error.to_string())?;
        Ok(changed > 0)
    }

    pub fn list_idea_notes(&self) -> Result<Vec<IdeaNote>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection
            .prepare(
                "SELECT n.id, n.title, n.body, n.created, n.updated,
                    (SELECT COUNT(*) FROM idea_attachments a WHERE a.note_id = n.id)
             FROM idea_notes n ORDER BY n.updated DESC, n.id DESC",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([], |row| {
                Ok(IdeaNote {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    body: row.get(2)?,
                    created: row.get(3)?,
                    updated: row.get(4)?,
                    attachment_count: row.get(5)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())
    }

    pub fn create_idea_note(&self) -> Result<IdeaNote, String> {
        let note = IdeaNote {
            id: Uuid::now_v7().to_string(),
            title: "Sem título".into(),
            body: String::new(),
            created: now_ms()?,
            updated: now_ms()?,
            attachment_count: 0,
        };
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection.execute("INSERT INTO idea_notes (id, title, body, created, updated) VALUES (?1, ?2, ?3, ?4, ?5)", params![note.id, note.title, note.body, note.created, note.updated]).map_err(|error| error.to_string())?;
        Ok(note)
    }

    pub fn save_idea_note(&self, id: &str, title: &str, body: &str) -> Result<IdeaNote, String> {
        let title = title.trim();
        if title.is_empty() || title.chars().count() > 140 || body.len() > 1_000_000 {
            return Err("A nota precisa de um título até 140 caracteres e texto até 1 MB.".into());
        }
        let updated = now_ms()?;
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "UPDATE idea_notes SET title = ?2, body = ?3, updated = ?4 WHERE id = ?1",
                params![id, title, body, updated],
            )
            .map_err(|error| error.to_string())?;
        if changed == 0 {
            return Err("Nota não encontrada.".into());
        }
        connection
            .query_row(
                "SELECT n.id, n.title, n.body, n.created, n.updated,
                    (SELECT COUNT(*) FROM idea_attachments a WHERE a.note_id = n.id)
             FROM idea_notes n WHERE n.id = ?1",
                [id],
                |row| {
                    Ok(IdeaNote {
                        id: row.get(0)?,
                        title: row.get(1)?,
                        body: row.get(2)?,
                        created: row.get(3)?,
                        updated: row.get(4)?,
                        attachment_count: row.get(5)?,
                    })
                },
            )
            .map_err(|error| error.to_string())
    }

    pub fn delete_idea_note(&self, id: &str) -> Result<bool, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection
            .execute("DELETE FROM idea_notes WHERE id = ?1", [id])
            .map(|count| count > 0)
            .map_err(|error| error.to_string())
    }

    pub fn list_idea_note_attachments(
        &self,
        note_id: &str,
    ) -> Result<Vec<TaskAttachmentInfo>, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let mut statement = connection.prepare("SELECT id, name, mime_type, length(bytes), created FROM idea_attachments WHERE note_id = ?1 ORDER BY created DESC, id DESC").map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([note_id], |row| {
                Ok(TaskAttachmentInfo {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    mime_type: row.get(2)?,
                    size: row.get::<_, i64>(3)? as usize,
                    created: row.get(4)?,
                })
            })
            .map_err(|error| error.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())
    }

    pub fn add_idea_note_attachment(
        &self,
        note_id: &str,
        name: &str,
        mime_type: &str,
        bytes: Vec<u8>,
    ) -> Result<TaskAttachmentInfo, String> {
        let name = name.trim();
        if name.is_empty()
            || name.len() > 255
            || name.contains('/')
            || name.contains('\\')
            || bytes.is_empty()
            || bytes.len() > 5_000_000
        {
            return Err("Anexo inválido. Escolhe um ficheiro até 5 MB.".into());
        }
        let info = TaskAttachmentInfo {
            id: Uuid::now_v7().to_string(),
            name: name.into(),
            mime_type: mime_type.chars().take(100).collect(),
            size: bytes.len(),
            created: now_ms()?,
        };
        let connection = self.connect().map_err(|error| error.to_string())?;
        connection.execute("INSERT INTO idea_attachments (id, note_id, name, mime_type, bytes, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)", params![info.id, note_id, info.name, info.mime_type, bytes, info.created]).map_err(|error| error.to_string())?;
        connection
            .execute(
                "UPDATE idea_notes SET updated = ?2 WHERE id = ?1",
                params![note_id, info.created],
            )
            .map_err(|error| error.to_string())?;
        Ok(info)
    }

    pub fn delete_idea_note_attachment(&self, note_id: &str, id: &str) -> Result<bool, String> {
        let connection = self.connect().map_err(|error| error.to_string())?;
        let changed = connection
            .execute(
                "DELETE FROM idea_attachments WHERE id = ?1 AND note_id = ?2",
                params![id, note_id],
            )
            .map_err(|error| error.to_string())?;
        if changed > 0 {
            connection
                .execute(
                    "UPDATE idea_notes SET updated = ?2 WHERE id = ?1",
                    params![note_id, now_ms()?],
                )
                .map_err(|error| error.to_string())?;
        }
        Ok(changed > 0)
    }
}

pub(super) fn validate_calendar_block(
    title: &str,
    day: Option<&str>,
    weekday: Option<i64>,
    start_minute: i64,
    end_minute: i64,
) -> Result<(), String> {
    if title.trim().is_empty() || title.chars().count() > 140 {
        return Err("Escreve um título até 140 caracteres.".into());
    }
    if day.is_some() == weekday.is_some() {
        return Err("Escolhe um dia ou uma repetição semanal.".into());
    }
    if let Some(day) = day {
        valid_day(day)?;
    }
    if weekday.is_some_and(|value| !(0..=6).contains(&value)) {
        return Err("Dia da semana inválido.".into());
    }
    if !(0..1440).contains(&start_minute)
        || !(1..=1440).contains(&end_minute)
        || end_minute <= start_minute
    {
        return Err("Intervalo horário inválido.".into());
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
    fn personal_calendar_blocks_are_independent_and_survive_backup() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let once = store
            .save_calendar_block(None, "Consulta", Some("2026-12-22"), None, 540, 600)
            .unwrap();
        let weekly = store
            .save_calendar_block(None, "Aulas", None, Some(2), 840, 960)
            .unwrap();
        assert!(store
            .save_calendar_block(None, "", Some("2026-12-22"), None, 540, 600)
            .is_err());
        assert!(store
            .save_calendar_block(None, "Errado", Some("2026-12-22"), Some(2), 540, 600)
            .is_err());
        assert!(store
            .save_calendar_block(None, "Errado", None, Some(7), 540, 600)
            .is_err());
        assert!(store
            .save_calendar_block(None, "Errado", None, Some(2), 600, 540)
            .is_err());
        let changed = store
            .save_calendar_block(Some(&weekly.id), "Aulas de inglês", None, Some(3), 850, 970)
            .unwrap();
        assert_eq!(changed.weekday, Some(3));
        assert_eq!(store.list_calendar_blocks().unwrap().len(), 2);
        assert!(store.list_for_project(INBOX_PROJECT_ID).unwrap().is_empty());
        let backup = read_backup_document(&store.connect().unwrap()).unwrap();
        validate_backup(&backup).unwrap();
        assert_eq!(backup.calendar_blocks.len(), 2);
        let mut old_json = serde_json::to_value(&backup).unwrap();
        old_json.as_object_mut().unwrap().remove("calendarBlocks");
        let old_backup: crate::store::backup::BackupDocument =
            serde_json::from_value(old_json).unwrap();
        assert!(old_backup.calendar_blocks.is_empty());
        let connection = store.connect().unwrap();
        let transaction = connection.unchecked_transaction().unwrap();
        write_backup_document(&transaction, &backup).unwrap();
        transaction.commit().unwrap();
        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.list_calendar_blocks().unwrap().len(), 2);
        assert!(reopened.delete_calendar_block(&once.id).unwrap());
        assert_eq!(reopened.list_calendar_blocks().unwrap().len(), 1);
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn version_24_database_migrates_calendar_blocks_without_touching_tasks() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let task = store
            .create_in_project("Original", INBOX_PROJECT_ID)
            .unwrap();
        let connection = store.connect().unwrap();
        connection
            .execute_batch(
                "DROP TABLE calendar_blocks;
                 ALTER TABLE project_folders DROP COLUMN color;
                 PRAGMA user_version = 24;",
            )
            .unwrap();
        drop(connection);
        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        let version: i64 = reopened
            .connect()
            .unwrap()
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 26);
        assert_eq!(reopened.list_calendar_blocks().unwrap().len(), 0);
        assert_eq!(
            reopened.list_for_project(INBOX_PROJECT_ID).unwrap()[0].id,
            task.id
        );
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn ideas_and_files_survive_backup_and_reopen() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        store
            .save_idea_text("Primeira ideia\nOutra possibilidade")
            .unwrap();
        let attachment = store
            .add_idea_attachment("rascunho.txt", "text/plain", b"conteudo".to_vec())
            .unwrap();
        assert_eq!(store.list_idea_attachments().unwrap()[0].size, 8);
        assert!(store
            .add_idea_attachment("../fora", "text/plain", vec![1])
            .is_err());

        let current = read_backup_document(&store.connect().unwrap()).unwrap();
        let mut old_json = serde_json::to_value(&current).unwrap();
        old_json.as_object_mut().unwrap().remove("ideaNotes");
        old_json["ideaAttachments"][0]
            .as_object_mut()
            .unwrap()
            .remove("noteId");
        let document: crate::store::backup::BackupDocument =
            serde_json::from_value(old_json).unwrap();
        validate_backup(&document).unwrap();
        assert_eq!(
            document.state.idea_text,
            "Primeira ideia\nOutra possibilidade"
        );
        assert_eq!(document.idea_attachments.len(), 1);

        store.save_idea_text("temporario").unwrap();
        store.delete_idea_attachment(&attachment.id).unwrap();
        let connection = store.connect().unwrap();
        let transaction = connection.unchecked_transaction().unwrap();
        write_backup_document(&transaction, &document).unwrap();
        transaction.commit().unwrap();
        assert_eq!(
            store.idea_text().unwrap(),
            "Primeira ideia\nOutra possibilidade"
        );
        assert_eq!(
            store.read_idea_attachment(&attachment.id).unwrap().bytes,
            b"conteudo"
        );

        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(
            reopened.idea_text().unwrap(),
            "Primeira ideia\nOutra possibilidade"
        );
        assert_eq!(reopened.list_idea_attachments().unwrap().len(), 1);
        assert_eq!(reopened.list_idea_notes().unwrap().len(), 1);
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn separate_idea_notes_keep_their_own_files_and_backup() {
        let path = test_path();
        let store = TaskStore::new(path.clone()).unwrap();
        let first = store.create_idea_note().unwrap();
        let second = store.create_idea_note().unwrap();
        store
            .save_idea_note(&first.id, "Viagem", "Pesquisar destinos")
            .unwrap();
        store
            .save_idea_note(&second.id, "Livro", "Escrever o capítulo")
            .unwrap();
        let file = store
            .add_idea_note_attachment(&first.id, "mapa.txt", "text/plain", b"mapa".to_vec())
            .unwrap();
        assert_eq!(
            store.list_idea_note_attachments(&first.id).unwrap().len(),
            1
        );
        assert!(store
            .list_idea_note_attachments(&second.id)
            .unwrap()
            .is_empty());
        assert_eq!(
            store
                .list_idea_notes()
                .unwrap()
                .iter()
                .find(|note| note.id == first.id)
                .unwrap()
                .attachment_count,
            1
        );
        let document = read_backup_document(&store.connect().unwrap()).unwrap();
        validate_backup(&document).unwrap();
        assert_eq!(document.idea_notes.len(), 2);
        assert_eq!(
            document.idea_attachments[0].note_id.as_deref(),
            Some(first.id.as_str())
        );
        let connection = store.connect().unwrap();
        let transaction = connection.unchecked_transaction().unwrap();
        write_backup_document(&transaction, &document).unwrap();
        transaction.commit().unwrap();
        assert_eq!(
            store.list_idea_note_attachments(&first.id).unwrap()[0].id,
            file.id
        );
        assert!(store.delete_idea_note(&first.id).unwrap());
        assert!(store.read_idea_attachment(&file.id).is_err());
        assert!(store
            .list_idea_note_attachments(&first.id)
            .unwrap()
            .is_empty());
        assert_eq!(store.list_idea_notes().unwrap().len(), 1);
        drop(store);
        let reopened = TaskStore::new(path.clone()).unwrap();
        assert_eq!(reopened.list_idea_notes().unwrap()[0].title, "Livro");
        drop(reopened);
        cleanup(&path);
    }
    #[test]
    fn version_twenty_three_scratchpad_becomes_first_note() {
        let connection = Connection::open_in_memory().unwrap();
        connection.execute_batch(
            "CREATE TABLE app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
             CREATE TABLE idea_attachments (id TEXT PRIMARY KEY, name TEXT NOT NULL, mime_type TEXT NOT NULL, bytes BLOB NOT NULL, created INTEGER NOT NULL);
             INSERT INTO app_state (key, value) VALUES ('idea_text', 'Uma ideia antiga');
             INSERT INTO idea_attachments (id, name, mime_type, bytes, created) VALUES ('file-1', 'nota.txt', 'text/plain', X'61', 100);
             PRAGMA user_version = 23;",
        ).unwrap();
        crate::db::migrate_v23_to_v24(&connection).unwrap();
        let (body, note_id): (String, String) = connection
            .query_row("SELECT body, id FROM idea_notes", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .unwrap();
        assert_eq!(body, "Uma ideia antiga");
        let file_note_id: String = connection
            .query_row(
                "SELECT note_id FROM idea_attachments WHERE id = 'file-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(file_note_id, note_id);
        let version: i64 = connection
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 24);
    }
}
