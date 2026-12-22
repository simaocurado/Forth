import { type Dispatch, type FormEvent, type SetStateAction, useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import Icon from '../../components/Icon';
import ColorField from '../../components/ColorField';
import { Dialog, DialogHeader } from '../../components/Dialog';
import type { Project, ProjectFolder } from '../../types/project';
import { DEFAULT_FOLDER_COLOR, FOLDER_COLOR_PRESETS, normalizeFolderColor } from './folderColor';

type FolderDialogState = { mode: 'create'; parentId: string | null } | { mode: 'edit'; folder: ProjectFolder };

type CreateProjectDialogProps = { saving: boolean; error: string | null; projectTitle: string; setProjectTitle: Dispatch<SetStateAction<string>>; projectBacklog: boolean; setProjectBacklog: Dispatch<SetStateAction<boolean>>; setProjectDialogOpen: Dispatch<SetStateAction<boolean>>; addProject: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function CreateProjectDialog({ saving, error, projectTitle, setProjectTitle, projectBacklog, setProjectBacklog, setProjectDialogOpen, addProject }: CreateProjectDialogProps) {
  const close = () => setProjectDialogOpen(false);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      onSubmit={addProject}
      className="confirm-dialog create-project-dialog dialog-form"
      labelledBy="create-project-heading"
      describedBy="create-project-description"
      initialFocusSelector="#project-title"
    >
      <DialogHeader
        icon="create_new_folder"
        title="Criar projeto"
        titleId="create-project-heading"
        description="Organiza as tarefas que pertencem ao mesmo trabalho."
        descriptionId="create-project-description"
        onClose={close}
        busy={saving}
      />
      <label className="dialog-field" htmlFor="project-title">
        <span>Nome do projeto <em aria-hidden="true">*</em></span>
        <span className="dialog-input-wrap">
          <Icon name="edit" />
          <input
            id="project-title"
            value={projectTitle}
            maxLength={60}
            disabled={saving}
            onChange={(event) => setProjectTitle(event.target.value)}
            autoComplete="off"
            placeholder="Ex.: Trabalho, Pessoal, Estudos"
            required
          />
        </span>
      </label>
      <label className="dialog-check-card">
        <input type="checkbox" checked={projectBacklog} disabled={saving} onChange={(event) => setProjectBacklog(event.target.checked)} />
        <span>
          <strong>Ativar backlog</strong>
          <small>Guarda tarefas para fazer mais tarde, fora da lista principal.</small>
        </span>
      </label>
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving || !projectTitle.trim()}>
          <Icon name="add" />{saving ? 'A criar…' : 'Criar projeto'}
        </button>
      </div>
    </Dialog>
  );
}

type DeleteProjectDialogProps = { saving: boolean; error: string | null; projectToDelete: Project; setProjectToDelete: Dispatch<SetStateAction<Project | null>>; deleteProject: (project: Project) => Promise<void>; };

export function DeleteProjectDialog({ saving, error, projectToDelete, setProjectToDelete, deleteProject }: DeleteProjectDialogProps) {
  const close = () => setProjectToDelete(null);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      className="confirm-dialog dialog-confirm dialog-danger"
      labelledBy="delete-project-heading"
      describedBy="delete-project-description"
      initialFocusSelector=".dialog-actions .secondary"
    >
      <DialogHeader icon="delete" tone="danger" title="Eliminar projeto?" titleId="delete-project-heading" onClose={close} busy={saving} />
      <div className="dialog-target">
        <Icon name={projectToDelete.icon || 'folder'} />
        <span>{projectToDelete.title}</span>
      </div>
      <p id="delete-project-description" className="dialog-copy">
        As tarefas, subtarefas, registos de tempo e anexos deste projeto serão eliminados. Esta ação não pode ser desfeita.
      </p>
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="button" className="destructive" disabled={saving} onClick={() => void deleteProject(projectToDelete)}>
          <Icon name="delete" />{saving ? 'A eliminar…' : 'Eliminar projeto'}
        </button>
      </div>
    </Dialog>
  );
}

type RenameProjectDialogProps = { saving: boolean; error: string | null; renameTitle: string; setRenameTitle: Dispatch<SetStateAction<string>>; setProjectToRename: Dispatch<SetStateAction<Project | null>>; renameProject: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function RenameProjectDialog({ saving, error, renameTitle, setRenameTitle, setProjectToRename, renameProject }: RenameProjectDialogProps) {
  const close = () => setProjectToRename(null);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      onSubmit={renameProject}
      className="confirm-dialog rename-project-dialog dialog-form"
      labelledBy="rename-project-heading"
      initialFocusSelector="#rename-project-title"
    >
      <DialogHeader
        icon="edit"
        title="Renomear projeto"
        titleId="rename-project-heading"
        description="Escolhe um nome curto e fácil de reconhecer na barra lateral."
        onClose={close}
        busy={saving}
      />
      <label className="dialog-field" htmlFor="rename-project-title">
        <span>Nome do projeto</span>
        <span className="dialog-input-wrap">
          <Icon name="edit" />
          <input
            id="rename-project-title"
            value={renameTitle}
            maxLength={60}
            onChange={(event) => setRenameTitle(event.target.value)}
            disabled={saving}
            autoComplete="off"
            required
          />
        </span>
      </label>
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving || !renameTitle.trim()}>
          <Icon name="save" />{saving ? 'A guardar…' : 'Guardar'}
        </button>
      </div>
    </Dialog>
  );
}

type FolderDialogProps = {
  saving: boolean;
  error: string | null;
  folderDialog: FolderDialogState;
  folderTitleDraft: string;
  folderColorDraft: string;
  setFolderTitleDraft: Dispatch<SetStateAction<string>>;
  setFolderColorDraft: Dispatch<SetStateAction<string>>;
  setFolderDialog: Dispatch<SetStateAction<FolderDialogState | null>>;
  saveFolder: (event: FormEvent<HTMLFormElement>) => Promise<void>;
};

export function FolderDialog({
  saving,
  error,
  folderDialog,
  folderTitleDraft,
  folderColorDraft,
  setFolderTitleDraft,
  setFolderColorDraft,
  setFolderDialog,
  saveFolder,
}: FolderDialogProps) {
  const dialogRef = useRef<HTMLFormElement>(null);
  const creating = folderDialog.mode === 'create';
  const activeColor = normalizeFolderColor(folderColorDraft || DEFAULT_FOLDER_COLOR);
  const heading = creating ? (folderDialog.parentId ? 'Nova subpasta' : 'Nova pasta') : 'Editar pasta';
  const description = creating
    ? 'Agrupa projetos no menu lateral dos Projetos.'
    : 'Atualiza o nome e a cor com que a pasta aparece nos Projetos.';
  const previewTitle = folderTitleDraft.trim() || 'Nome da pasta';
  const submitLabel = saving
    ? 'A guardar…'
    : creating
      ? (folderDialog.parentId ? 'Criar subpasta' : 'Criar pasta')
      : 'Guardar alterações';

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLInputElement>('#folder-title')?.focus());
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && !saving) {
      event.preventDefault();
      setFolderDialog(null);
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled)',
      ),
    ).filter((element) => element.offsetParent !== null);
    if (controls.length === 0) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (!saving && event.target === event.currentTarget) setFolderDialog(null);
      }}
    >
      <form
        ref={dialogRef}
        className="confirm-dialog folder-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folder-heading"
        aria-describedby="folder-description"
        onSubmit={saveFolder}
        onKeyDown={handleKeyDown}
      >
        <header className="folder-dialog-head">
          <div className="folder-dialog-title">
            <span className="folder-dialog-icon" style={{ color: activeColor }}>
              <Icon name={creating ? 'folder' : 'folder_open'} />
            </span>
            <div>
              <h2 id="folder-heading">{heading}</h2>
              <p id="folder-description">{description}</p>
            </div>
          </div>
          <button
            type="button"
            className="folder-dialog-close"
            disabled={saving}
            onClick={() => setFolderDialog(null)}
            aria-label="Fechar"
            title="Fechar"
          >
            <Icon name="close" />
          </button>
        </header>

        <div className="folder-dialog-preview" aria-hidden="true">
          <span className="folder-preview-icon" style={{ color: activeColor }}>
            <Icon name={creating ? 'folder' : 'folder_open'} />
          </span>
          <span className="folder-preview-text">
            <strong>{previewTitle}</strong>
            <small>Pré-visualização na barra lateral</small>
          </span>
        </div>

        <label className="folder-field" htmlFor="folder-title">
          <span className="create-field-label">Nome da pasta <span aria-hidden="true">*</span></span>
          <span className="folder-input-wrap">
            <Icon name="edit" />
            <input
              id="folder-title"
              value={folderTitleDraft}
              maxLength={60}
              disabled={saving}
              placeholder="Introduza o nome da pasta"
              onChange={(event) => setFolderTitleDraft(event.target.value)}
              autoComplete="off"
              required
            />
          </span>
        </label>

        <ColorField
          id="folder-color"
          label="Cor da pasta"
          value={activeColor}
          presets={FOLDER_COLOR_PRESETS}
          onChange={setFolderColorDraft}
          disabled={saving}
        />

        <p className="folder-dialog-hint">As pastas organizam o menu lateral; os projetos e as tarefas não são alterados.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" disabled={saving} onClick={() => setFolderDialog(null)}>Cancelar</button>
          <button type="submit" className="primary" disabled={saving || !folderTitleDraft.trim()}>{submitLabel}</button>
        </div>
      </form>
    </div>
  );
}

type DeleteFolderDialogProps = { saving: boolean; folderToDelete: ProjectFolder; setFolderToDelete: Dispatch<SetStateAction<ProjectFolder | null>>; deleteFolder: (folder: ProjectFolder) => Promise<void>; };

export function DeleteFolderDialog({ saving, folderToDelete, setFolderToDelete, deleteFolder }: DeleteFolderDialogProps) {
  const close = () => setFolderToDelete(null);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      className="confirm-dialog dialog-confirm dialog-danger"
      labelledBy="delete-folder-heading"
      describedBy="delete-folder-description"
      initialFocusSelector=".dialog-actions .secondary"
    >
      <DialogHeader icon="delete" tone="danger" title="Eliminar pasta?" titleId="delete-folder-heading" onClose={close} busy={saving} />
      <div className="dialog-target">
        <Icon name="folder_open" style={folderToDelete.color ? { color: folderToDelete.color } : undefined} />
        <span>{folderToDelete.title}</span>
      </div>
      <p id="delete-folder-description" className="dialog-copy">
        Os projetos e subpastas passam para o nível superior. As tarefas não são alteradas.
      </p>
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="button" className="destructive" disabled={saving} onClick={() => void deleteFolder(folderToDelete)}>
          <Icon name="delete" />Eliminar
        </button>
      </div>
    </Dialog>
  );
}

type MoveProjectFolderDialogProps = { saving: boolean; error: string | null; projectFolderTarget: Project; projectFolderChoice: string; setProjectFolderChoice: Dispatch<SetStateAction<string>>; folders: ProjectFolder[]; folderPath: (folder: ProjectFolder) => string; setProjectFolderTarget: Dispatch<SetStateAction<Project | null>>; saveProjectFolder: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function MoveProjectFolderDialog({ saving, error, projectFolderTarget, projectFolderChoice, setProjectFolderChoice, folders, folderPath, setProjectFolderTarget, saveProjectFolder }: MoveProjectFolderDialogProps) {
  const close = () => setProjectFolderTarget(null);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      onSubmit={saveProjectFolder}
      className="confirm-dialog folder-move-dialog dialog-form"
      labelledBy="move-folder-heading"
      initialFocusSelector="#project-folder-choice"
    >
      <DialogHeader
        icon="drive_file_move"
        title="Mover para pasta"
        titleId="move-folder-heading"
        description="Escolhe onde este projeto aparece na barra lateral."
        onClose={close}
        busy={saving}
      />
      <div className="dialog-target">
        <Icon name={projectFolderTarget.icon || 'folder'} />
        <span>{projectFolderTarget.title}</span>
      </div>
      <label className="dialog-field" htmlFor="project-folder-choice">
        <span>Pasta</span>
        <span className="dialog-select-wrap">
          <Icon name="folder_open" />
          <select id="project-folder-choice" value={projectFolderChoice} disabled={saving} onChange={(event) => setProjectFolderChoice(event.target.value)}>
            <option value="">Sem pasta (raiz)</option>
            {folders.map((folder) => <option key={folder.id} value={folder.id}>{folderPath(folder)}</option>)}
          </select>
          <Icon name="expand_more" />
        </span>
      </label>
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
