import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import type { Tag } from '../../types/tag';
import type { Task } from '../../types/task';

type CreateTagDialogProps = { saving: boolean; error: string | null; tagTitle: string; setTagTitle: Dispatch<SetStateAction<string>>; setTagDialogOpen: Dispatch<SetStateAction<boolean>>; setMissingTagTarget: Dispatch<SetStateAction<{ viewId: string; tagId: string } | null>>; addTag: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function CreateTagDialog({ saving, error, tagTitle, setTagTitle, setTagDialogOpen, setMissingTagTarget, addTag }: CreateTagDialogProps) {
  return (
<div className="dialog-backdrop"><form className="confirm-dialog create-tag-dialog" role="dialog" aria-modal="true" aria-labelledby="create-tag-heading" onSubmit={addTag} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) { setTagDialogOpen(false); setMissingTagTarget(null); } }}>
        <h2 id="create-tag-heading">Criar tag</h2>
        <label className="create-field-label" htmlFor="create-tag-title">Nome da tag *</label>
        <input id="create-tag-title" autoFocus value={tagTitle} maxLength={60} disabled={saving} onChange={(event) => setTagTitle(event.target.value)} autoComplete="off" />
        <p className="dialog-field-hint">Usa etiquetas para encontrar e agrupar tarefas em vários projetos.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={saving} onClick={() => { setTagDialogOpen(false); setMissingTagTarget(null); }}>Cancelar</button><button type="submit" className="primary" disabled={saving || !tagTitle.trim()}>{saving ? 'A criar…' : 'Criar etiqueta'}</button></div>
      </form></div>
  );
}

type RenameTagDialogProps = { saving: boolean; error: string | null; tagRenameTitle: string; setTagRenameTitle: Dispatch<SetStateAction<string>>; setTagRenameTarget: Dispatch<SetStateAction<Tag | null>>; renameTagFromMenu: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function RenameTagDialog({ saving, error, tagRenameTitle, setTagRenameTitle, setTagRenameTarget, renameTagFromMenu }: RenameTagDialogProps) {
  return (
<div className="dialog-backdrop"><form className="confirm-dialog rename-project-dialog" role="dialog" aria-modal="true" aria-labelledby="rename-tag-heading" onSubmit={renameTagFromMenu} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setTagRenameTarget(null); }}>
        <h2 id="rename-tag-heading">Mudar o nome da etiqueta</h2>
        <label htmlFor="rename-tag-title">Nome</label>
        <input id="rename-tag-title" autoFocus value={tagRenameTitle} maxLength={60} disabled={saving} onChange={(event) => setTagRenameTitle(event.target.value)} autoComplete="off" />
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={saving} onClick={() => setTagRenameTarget(null)}>Cancelar</button><button type="submit" className="primary" disabled={saving || !tagRenameTitle.trim()}>{saving ? 'A guardar…' : 'Salvar'}</button></div>
      </form></div>
  );
}

type DeleteTagDialogProps = { saving: boolean; tagToDelete: Tag; setTagToDelete: Dispatch<SetStateAction<Tag | null>>; confirmDeleteTag: () => Promise<void>; };

export function DeleteTagDialog({ saving, tagToDelete, setTagToDelete, confirmDeleteTag }: DeleteTagDialogProps) {
  return (
<div className="dialog-backdrop"><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-tag-heading" onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setTagToDelete(null); }}>
        <h2 id="delete-tag-heading">Eliminar etiqueta?</h2>
        <p>Eliminar a etiqueta <strong>{tagToDelete.title}</strong>? As tarefas mantêm-se e perdem só a etiqueta.</p>
        <div className="dialog-actions"><button type="button" className="secondary" autoFocus disabled={saving} onClick={() => setTagToDelete(null)}>Cancelar</button><button type="button" className="destructive" disabled={saving} onClick={() => void confirmDeleteTag()}>Eliminar</button></div>
      </div></div>
  );
}

type TagPickerDialogProps = { saving: boolean; error: string | null; taskToTag: Task; tags: Tag[]; setTaskToTag: Dispatch<SetStateAction<Task | null>>; newTagTitle: string; setNewTagTitle: Dispatch<SetStateAction<string>>; setTaskTags: (task: Task, tagIds: string[]) => Promise<void>; addTagFromDialog: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function TagPickerDialog({ saving, error, taskToTag, tags, setTaskToTag, newTagTitle, setNewTagTitle, setTaskTags, addTagFromDialog }: TagPickerDialogProps) {
  return (
(
        <div className="dialog-backdrop">
          <div
            className="confirm-dialog task-tags-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-tags-heading"
            onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setTaskToTag(null); }}
          >
            <h2 id="task-tags-heading">Etiquetas: {taskToTag.title}</h2>
            {tags.length === 0 ? (
              <p className="empty">Ainda não há etiquetas. Cria a primeira abaixo.</p>
            ) : (
              <ul className="tag-picker">
                {tags.map((tag) => {
                  const selected = taskToTag.tags.some((item) => item.id === tag.id);
                  return (
                    <li key={tag.id}>
                      <label>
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
                        <span>{tag.title}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {error && <p role="alert" className="error">{error}</p>}
            <form className="tag-create-form" onSubmit={addTagFromDialog}>
              <label htmlFor="new-tag-title">Nova etiqueta</label>
              <div className="tag-create-row">
                <input
                  id="new-tag-title"
                  value={newTagTitle}
                  maxLength={60}
                  disabled={saving}
                  autoComplete="off"
                  placeholder="Nome da etiqueta"
                  onChange={(event) => setNewTagTitle(event.target.value)}
                />
                <button type="submit" className="secondary" disabled={saving || !newTagTitle.trim()}>Criar</button>
              </div>
            </form>
            <div className="dialog-actions">
              <button type="button" className="primary" autoFocus onClick={() => setTaskToTag(null)}>Fechar</button>
            </div>
          </div>
        </div>
      )
  );
}

type TagsManagerDialogProps = { saving: boolean; error: string | null; tags: Tag[]; tagDrafts: Record<string, string>; setTagDrafts: Dispatch<SetStateAction<Record<string, string>>>; tagToDelete: Tag | null; setTagToDelete: Dispatch<SetStateAction<Tag | null>>; setTagsManagerOpen: Dispatch<SetStateAction<boolean>>; renameTag: (tag: Tag) => Promise<void>; confirmDeleteTag: () => Promise<void>; };

export function TagsManagerDialog({ saving, error, tags, tagDrafts, setTagDrafts, tagToDelete, setTagToDelete, setTagsManagerOpen, renameTag, confirmDeleteTag }: TagsManagerDialogProps) {
  return (
(
        <div className="dialog-backdrop">
          <div
            className="confirm-dialog tags-manager-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tags-manager-heading"
            onKeyDown={(event) => { if (event.key === 'Escape' && !saving) { setTagsManagerOpen(false); setTagToDelete(null); } }}
          >
            <h2 id="tags-manager-heading">Gerir etiquetas</h2>
            {error && <p role="alert" className="error">{error}</p>}
            {tags.length === 0 ? (
              <p className="empty">Ainda não há etiquetas. Cria uma no menu de uma tarefa.</p>
            ) : (
              <ul className="tags-manager-list">
                {tags.map((tag) => {
                  const draft = tagDrafts[tag.id] ?? tag.title;
                  return (
                    <li key={tag.id}>
                      <input
                        aria-label={`Nome da etiqueta ${tag.title}`}
                        value={draft}
                        maxLength={60}
                        disabled={saving}
                        onChange={(event) => setTagDrafts((current) => ({ ...current, [tag.id]: event.target.value }))}
                      />
                      <button
                        type="button"
                        className="secondary"
                        disabled={saving || !draft.trim() || draft.trim() === tag.title}
                        onClick={() => void renameTag(tag)}
                      >
                        Guardar
                      </button>
                      <button type="button" className="destructive" disabled={saving} onClick={() => setTagToDelete(tag)}>
                        Eliminar
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {tagToDelete && (
              <div className="backup-confirm">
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
              <button type="button" className="primary" onClick={() => { setTagsManagerOpen(false); setTagToDelete(null); }}>Fechar</button>
            </div>
          </div>
        </div>
      )
  );
}
