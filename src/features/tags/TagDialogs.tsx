import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import Icon from '../../components/Icon';
import { Dialog, DialogHeader } from '../../components/Dialog';
import type { Tag } from '../../types/tag';
import type { Task } from '../../types/task';

type CreateTagDialogProps = { saving: boolean; error: string | null; tagTitle: string; setTagTitle: Dispatch<SetStateAction<string>>; setTagDialogOpen: Dispatch<SetStateAction<boolean>>; setMissingTagTarget: Dispatch<SetStateAction<{ viewId: string; tagId: string } | null>>; addTag: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function CreateTagDialog({ saving, error, tagTitle, setTagTitle, setTagDialogOpen, setMissingTagTarget, addTag }: CreateTagDialogProps) {
  const close = () => { setTagDialogOpen(false); setMissingTagTarget(null); };
  return (
    <Dialog
      onClose={close}
      busy={saving}
      onSubmit={addTag}
      className="confirm-dialog create-tag-dialog dialog-form"
      labelledBy="create-tag-heading"
      describedBy="create-tag-description"
      initialFocusSelector="#create-tag-title"
    >
      <DialogHeader
        icon="label"
        title="Criar etiqueta"
        titleId="create-tag-heading"
        description="Usa etiquetas para encontrar e agrupar tarefas em vários projetos."
        descriptionId="create-tag-description"
        onClose={close}
        busy={saving}
      />
      <label className="dialog-field" htmlFor="create-tag-title">
        <span>Nome da etiqueta <em aria-hidden="true">*</em></span>
        <span className="dialog-input-wrap">
          <Icon name="label" />
          <input
            id="create-tag-title"
            value={tagTitle}
            maxLength={60}
            disabled={saving}
            onChange={(event) => setTagTitle(event.target.value)}
            autoComplete="off"
            placeholder="Ex.: Urgente, Casa, Reunião"
            required
          />
        </span>
      </label>
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving || !tagTitle.trim()}>
          <Icon name="add" />{saving ? 'A criar…' : 'Criar etiqueta'}
        </button>
      </div>
    </Dialog>
  );
}

type RenameTagDialogProps = { saving: boolean; error: string | null; tagRenameTitle: string; setTagRenameTitle: Dispatch<SetStateAction<string>>; setTagRenameTarget: Dispatch<SetStateAction<Tag | null>>; renameTagFromMenu: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function RenameTagDialog({ saving, error, tagRenameTitle, setTagRenameTitle, setTagRenameTarget, renameTagFromMenu }: RenameTagDialogProps) {
  const close = () => setTagRenameTarget(null);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      onSubmit={renameTagFromMenu}
      className="confirm-dialog rename-project-dialog dialog-form"
      labelledBy="rename-tag-heading"
      initialFocusSelector="#rename-tag-title"
    >
      <DialogHeader
        icon="edit"
        title="Mudar o nome da etiqueta"
        titleId="rename-tag-heading"
        description="O novo nome aparece em todas as tarefas com esta etiqueta."
        onClose={close}
        busy={saving}
      />
      <label className="dialog-field" htmlFor="rename-tag-title">
        <span>Nome</span>
        <span className="dialog-input-wrap">
          <Icon name="label" />
          <input
            id="rename-tag-title"
            value={tagRenameTitle}
            maxLength={60}
            disabled={saving}
            onChange={(event) => setTagRenameTitle(event.target.value)}
            autoComplete="off"
            required
          />
        </span>
      </label>
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving || !tagRenameTitle.trim()}>
          <Icon name="save" />{saving ? 'A guardar…' : 'Guardar'}
        </button>
      </div>
    </Dialog>
  );
}

type DeleteTagDialogProps = { saving: boolean; tagToDelete: Tag; setTagToDelete: Dispatch<SetStateAction<Tag | null>>; confirmDeleteTag: () => Promise<void>; };

export function DeleteTagDialog({ saving, tagToDelete, setTagToDelete, confirmDeleteTag }: DeleteTagDialogProps) {
  const close = () => setTagToDelete(null);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      className="confirm-dialog dialog-confirm dialog-danger"
      labelledBy="delete-tag-heading"
      describedBy="delete-tag-description"
      initialFocusSelector=".dialog-actions .secondary"
    >
      <DialogHeader icon="delete" tone="danger" title="Eliminar etiqueta?" titleId="delete-tag-heading" onClose={close} busy={saving} />
      <div className="dialog-target">
        <Icon name="label" />
        <span>{tagToDelete.title}</span>
      </div>
      <p id="delete-tag-description" className="dialog-copy">
        As tarefas mantêm-se e perdem apenas esta etiqueta. Esta ação não pode ser desfeita.
      </p>
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="button" className="destructive" disabled={saving} onClick={() => void confirmDeleteTag()}>
          <Icon name="delete" />{saving ? 'A eliminar…' : 'Eliminar'}
        </button>
      </div>
    </Dialog>
  );
}

type TagPickerDialogProps = { saving: boolean; error: string | null; taskToTag: Task; tags: Tag[]; setTaskToTag: Dispatch<SetStateAction<Task | null>>; newTagTitle: string; setNewTagTitle: Dispatch<SetStateAction<string>>; setTaskTags: (task: Task, tagIds: string[]) => Promise<void>; addTagFromDialog: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function TagPickerDialog({ saving, error, taskToTag, tags, setTaskToTag, newTagTitle, setNewTagTitle, setTaskTags, addTagFromDialog }: TagPickerDialogProps) {
  const close = () => setTaskToTag(null);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      className="confirm-dialog task-tags-dialog dialog-form"
      labelledBy="task-tags-heading"
      describedBy="task-tags-task"
      initialFocusSelector={tags.length > 0 ? '.tag-picker input' : '#new-tag-title'}
    >
      <DialogHeader
        icon="label"
        title="Etiquetas da tarefa"
        titleId="task-tags-heading"
        description={taskToTag.title}
        descriptionId="task-tags-task"
        onClose={close}
        busy={saving}
      />
      {tags.length === 0 ? (
        <p className="dialog-empty"><Icon name="label_off" />Ainda não há etiquetas. Cria a primeira abaixo.</p>
      ) : (
        <ul className="tag-picker" aria-label="Etiquetas disponíveis">
          {tags.map((tag) => {
            const selected = taskToTag.tags.some((item) => item.id === tag.id);
            return (
              <li key={tag.id}>
                <label className={selected ? 'tag-picker-option selected' : 'tag-picker-option'}>
                  <Icon name="label" />
                  <span>{tag.title}</span>
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={saving}
                    onChange={(event) => {
                      const currentIds = taskToTag.tags.map((item) => item.id);
                      const nextIds = event.target.checked
                        ? [...currentIds, tag.id]
                        : currentIds.filter((id) => id !== tag.id);
                      void setTaskTags(taskToTag, nextIds);
                    }}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      <form className="tag-create-form" onSubmit={addTagFromDialog}>
        <label htmlFor="new-tag-title">Nova etiqueta</label>
        <div className="tag-create-row">
          <span className="dialog-input-wrap">
            <Icon name="add" />
            <input
              id="new-tag-title"
              value={newTagTitle}
              maxLength={60}
              disabled={saving}
              autoComplete="off"
              placeholder="Nome da etiqueta"
              onChange={(event) => setNewTagTitle(event.target.value)}
            />
          </span>
          <button type="submit" className="secondary" disabled={saving || !newTagTitle.trim()}>
            <Icon name="add" />Criar
          </button>
        </div>
      </form>
      <div className="dialog-actions">
        <button type="button" className="primary" onClick={close}>
          <Icon name="check" />Concluído
        </button>
      </div>
    </Dialog>
  );
}

type TagsManagerDialogProps = { saving: boolean; error: string | null; tags: Tag[]; tagDrafts: Record<string, string>; setTagDrafts: Dispatch<SetStateAction<Record<string, string>>>; tagToDelete: Tag | null; setTagToDelete: Dispatch<SetStateAction<Tag | null>>; setTagsManagerOpen: Dispatch<SetStateAction<boolean>>; renameTag: (tag: Tag) => Promise<void>; confirmDeleteTag: () => Promise<void>; };

export function TagsManagerDialog({ saving, error, tags, tagDrafts, setTagDrafts, tagToDelete, setTagToDelete, setTagsManagerOpen, renameTag, confirmDeleteTag }: TagsManagerDialogProps) {
  const close = () => { setTagsManagerOpen(false); setTagToDelete(null); };
  return (
    <Dialog
      onClose={close}
      busy={saving}
      className="confirm-dialog tags-manager-dialog dialog-form"
      labelledBy="tags-manager-heading"
      describedBy="tags-manager-description"
      initialFocusSelector={tags.length > 0 ? '.tags-manager-row input' : '.dialog-actions .primary'}
    >
      <DialogHeader
        icon="label"
        title="Gerir etiquetas"
        titleId="tags-manager-heading"
        description="Muda o nome ou elimina etiquetas. As tarefas mantêm-se sempre."
        descriptionId="tags-manager-description"
        onClose={close}
        busy={saving}
      />
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      {tags.length === 0 ? (
        <p className="dialog-empty"><Icon name="label_off" />Ainda não há etiquetas. Cria uma no menu de uma tarefa.</p>
      ) : (
        <ul className="tags-manager-list">
          {tags.map((tag) => {
            const draft = tagDrafts[tag.id] ?? tag.title;
            return (
              <li key={tag.id} className="tags-manager-row">
                <span className="tags-manager-icon"><Icon name="label" /></span>
                <input
                  aria-label={`Nome da etiqueta ${tag.title}`}
                  value={draft}
                  maxLength={60}
                  disabled={saving}
                  onChange={(event) => setTagDrafts((current) => ({ ...current, [tag.id]: event.target.value }))}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Guardar nome de ${tag.title}`}
                  title="Guardar nome"
                  disabled={saving || !draft.trim() || draft.trim() === tag.title}
                  onClick={() => void renameTag(tag)}
                >
                  <Icon name="save" />
                </button>
                <button
                  type="button"
                  className="icon-button is-danger"
                  aria-label={`Eliminar etiqueta ${tag.title}`}
                  title="Eliminar etiqueta"
                  disabled={saving}
                  onClick={() => setTagToDelete(tag)}
                >
                  <Icon name="delete" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {tagToDelete && (
        <div className="dialog-inline-confirm" role="group" aria-label="Confirmar eliminação da etiqueta">
          <p>Eliminar a etiqueta <strong>{tagToDelete.title}</strong>? As tarefas mantêm-se e perdem só a etiqueta.</p>
          <div className="dialog-actions">
            <button type="button" className="secondary" disabled={saving} onClick={() => setTagToDelete(null)}>Cancelar</button>
            <button type="button" className="destructive" disabled={saving} onClick={() => void confirmDeleteTag()}>
              {saving ? 'A eliminar…' : 'Eliminar etiqueta'}
            </button>
          </div>
        </div>
      )}
      <div className="dialog-actions">
        <button type="button" className="primary" onClick={close}>
          <Icon name="check" />Concluído
        </button>
      </div>
    </Dialog>
  );
}
