import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import Icon from '../../components/Icon';
import { Dialog, DialogHeader } from '../../components/Dialog';
import type { Task } from '../../types/task';

type DeleteTaskDialogProps = { taskToDelete: Task; setTaskToDelete: Dispatch<SetStateAction<Task | null>>; confirmDelete: () => Promise<void> };

export function DeleteTaskDialog({ taskToDelete, setTaskToDelete, confirmDelete }: DeleteTaskDialogProps) {
  const close = () => setTaskToDelete(null);
  return (
    <Dialog
      onClose={close}
      className="confirm-dialog dialog-confirm dialog-danger"
      labelledBy="delete-heading"
      describedBy="delete-description"
      initialFocusSelector=".dialog-actions .secondary"
    >
      <DialogHeader icon="delete" tone="danger" title="Eliminar tarefa?" titleId="delete-heading" onClose={close} />
      <div className="dialog-target">
        <Icon name={taskToDelete.parentId ? 'subdirectory_arrow_right' : 'task_alt'} />
        <span>{taskToDelete.title}</span>
      </div>
      <p id="delete-description" className="dialog-copy">
        A tarefa e as subtarefas visíveis serão eliminadas. Podes desfazer durante 5 segundos.
      </p>
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={close}>Cancelar</button>
        <button type="button" className="destructive" onClick={() => void confirmDelete()}>
          <Icon name="delete" />Eliminar
        </button>
      </div>
    </Dialog>
  );
}

type TaskNotesDialogProps = { saving: boolean; error: string | null; taskToEditNotes: Task; notesDraft: string; setNotesDraft: Dispatch<SetStateAction<string>>; setTaskToEditNotes: Dispatch<SetStateAction<Task | null>>; saveNotes: (event: FormEvent<HTMLFormElement>) => Promise<void> };

export function TaskNotesDialog({ saving, error, taskToEditNotes, notesDraft, setNotesDraft, setTaskToEditNotes, saveNotes }: TaskNotesDialogProps) {
  const close = () => setTaskToEditNotes(null);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      onSubmit={saveNotes}
      className="confirm-dialog dialog-form task-notes-dialog"
      labelledBy="task-notes-heading"
      describedBy="task-notes-task"
      initialFocusSelector="#task-notes-content"
    >
      <DialogHeader
        icon="notes"
        title="Notas da tarefa"
        titleId="task-notes-heading"
        description={taskToEditNotes.title}
        descriptionId="task-notes-task"
        onClose={close}
        busy={saving}
      />
      <label className="dialog-field" htmlFor="task-notes-content">
        <span>Notas</span>
        <textarea
          id="task-notes-content"
          rows={9}
          value={notesDraft}
          disabled={saving}
          onChange={(event) => setNotesDraft(event.target.value)}
          placeholder="Escreve notas para esta tarefa"
        />
      </label>
      <p className="dialog-field-hint">As notas ficam guardadas nesta tarefa e entram no backup Forth.</p>
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving}>
          <Icon name="save" />{saving ? 'A guardar…' : 'Guardar'}
        </button>
      </div>
    </Dialog>
  );
}
