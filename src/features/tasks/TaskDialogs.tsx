import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import type { Task } from '../../types/task';

type DeleteTaskDialogProps = { taskToDelete: Task; setTaskToDelete: Dispatch<SetStateAction<Task | null>>; confirmDelete: () => Promise<void> };

export function DeleteTaskDialog({ taskToDelete, setTaskToDelete, confirmDelete }: DeleteTaskDialogProps) {
  return (
(
        <div className="dialog-backdrop">
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-heading"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setTaskToDelete(null);
            }}
          >
            <h2 id="delete-heading">Eliminar tarefa?</h2>
            <p>{taskToDelete.title}</p>
            <div className="dialog-actions">
              <button type="button" className="secondary" autoFocus onClick={() => setTaskToDelete(null)}>
                Cancelar
              </button>
              <button type="button" className="destructive" onClick={() => void confirmDelete()}>
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )
  );
}

type TaskNotesDialogProps = { saving: boolean; error: string | null; taskToEditNotes: Task; notesDraft: string; setNotesDraft: Dispatch<SetStateAction<string>>; setTaskToEditNotes: Dispatch<SetStateAction<Task | null>>; saveNotes: (event: FormEvent<HTMLFormElement>) => Promise<void> };

export function TaskNotesDialog({ saving, error, taskToEditNotes, notesDraft, setNotesDraft, setTaskToEditNotes, saveNotes }: TaskNotesDialogProps) {
  return (
(
        <div className="dialog-backdrop">
          <form
            className="confirm-dialog task-notes-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-notes-heading"
            onSubmit={saveNotes}
            onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setTaskToEditNotes(null); }}
          >
            <h2 id="task-notes-heading">Notas: {taskToEditNotes.title}</h2>
            <label className="visually-hidden" htmlFor="task-notes-content">Notas da tarefa</label>
            <textarea id="task-notes-content" autoFocus rows={9} value={notesDraft} disabled={saving} onChange={(event) => setNotesDraft(event.target.value)} placeholder="Escreve notas para esta tarefa" />
            {error && <p role="alert" className="error">{error}</p>}
            <div className="dialog-actions">
              <button type="button" className="secondary" disabled={saving} onClick={() => setTaskToEditNotes(null)}>Cancelar</button>
              <button type="submit" className="primary" disabled={saving}>{saving ? 'A guardar…' : 'Guardar'}</button>
            </div>
          </form>
        </div>
      )
  );
}
