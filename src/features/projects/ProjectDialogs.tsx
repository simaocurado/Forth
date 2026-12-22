import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import type { Project, ProjectFolder } from '../../types/project';

type FolderDialogState = { mode: 'create'; parentId: string | null } | { mode: 'edit'; folder: ProjectFolder };

type CreateProjectDialogProps = { saving: boolean; error: string | null; projectTitle: string; setProjectTitle: Dispatch<SetStateAction<string>>; projectBacklog: boolean; setProjectBacklog: Dispatch<SetStateAction<boolean>>; setProjectDialogOpen: Dispatch<SetStateAction<boolean>>; addProject: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function CreateProjectDialog({ saving, error, projectTitle, setProjectTitle, projectBacklog, setProjectBacklog, setProjectDialogOpen, addProject }: CreateProjectDialogProps) {
  return (
<div className="dialog-backdrop"><form className="confirm-dialog create-project-dialog" role="dialog" aria-modal="true" aria-labelledby="create-project-heading" onSubmit={addProject} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setProjectDialogOpen(false); }}>
        <h2 id="create-project-heading">Criar projeto</h2>
        <p className="dialog-intro">Organiza as tarefas que pertencem ao mesmo trabalho.</p>
        <label className="create-field-label" htmlFor="project-title">Nome do projeto <span aria-hidden="true">*</span></label>
        <input id="project-title" autoFocus value={projectTitle} maxLength={60} disabled={saving} onChange={(event) => setProjectTitle(event.target.value)} autoComplete="off" />
        <label className="create-option"><input type="checkbox" checked={projectBacklog} disabled={saving} onChange={(event) => setProjectBacklog(event.target.checked)} /><span><strong>Ativar backlog</strong><small>Guarda tarefas para fazer mais tarde, fora da lista principal.</small></span></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={saving} onClick={() => setProjectDialogOpen(false)}>Cancelar</button><button type="submit" className="primary" disabled={saving || !projectTitle.trim()}>{saving ? 'A criar…' : 'Criar projeto'}</button></div>
      </form></div>
  );
}

type DeleteProjectDialogProps = { saving: boolean; error: string | null; projectToDelete: Project; setProjectToDelete: Dispatch<SetStateAction<Project | null>>; deleteProject: (project: Project) => Promise<void>; };

export function DeleteProjectDialog({ saving, error, projectToDelete, setProjectToDelete, deleteProject }: DeleteProjectDialogProps) {
  return (
<div className="dialog-backdrop"><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-project-heading" onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setProjectToDelete(null); }}><h2 id="delete-project-heading">Eliminar projeto?</h2><p><strong>{projectToDelete.title}</strong></p><p>As tarefas, subtarefas, registos de tempo e anexos deste projeto serão eliminados. Esta ação não pode ser desfeita.</p>{error && <p className="error" role="alert">{error}</p>}<div className="dialog-actions"><button type="button" className="secondary" autoFocus disabled={saving} onClick={() => setProjectToDelete(null)}>Cancelar</button><button type="button" className="destructive" disabled={saving} onClick={() => void deleteProject(projectToDelete)}>{saving ? 'A eliminar…' : 'Eliminar projeto'}</button></div></div></div>
  );
}

type RenameProjectDialogProps = { saving: boolean; error: string | null; renameTitle: string; setRenameTitle: Dispatch<SetStateAction<string>>; setProjectToRename: Dispatch<SetStateAction<Project | null>>; renameProject: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function RenameProjectDialog({ saving, error, renameTitle, setRenameTitle, setProjectToRename, renameProject }: RenameProjectDialogProps) {
  return (
(
        <div className="dialog-backdrop">
          <form
            className="confirm-dialog rename-project-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rename-project-heading"
            onSubmit={renameProject}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !saving) setProjectToRename(null);
            }}
          >
            <h2 id="rename-project-heading">Renomear projeto</h2>
            <label htmlFor="rename-project-title">Nome do projeto</label>
            <input
              id="rename-project-title"
              autoFocus
              value={renameTitle}
              onChange={(event) => setRenameTitle(event.target.value)}
              disabled={saving}
            />
            {error && <p role="alert" className="error">{error}</p>}
            <div className="dialog-actions">
              <button type="button" className="secondary" disabled={saving} onClick={() => setProjectToRename(null)}>Cancelar</button>
              <button type="submit" className="primary" disabled={saving || !renameTitle.trim()}>{saving ? 'A guardar…' : 'Guardar'}</button>
            </div>
          </form>
        </div>
      )
  );
}

type FolderDialogProps = { saving: boolean; error: string | null; folderDialog: FolderDialogState; folderTitleDraft: string; setFolderTitleDraft: Dispatch<SetStateAction<string>>; setFolderDialog: Dispatch<SetStateAction<FolderDialogState | null>>; saveFolder: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function FolderDialog({ saving, error, folderDialog, folderTitleDraft, setFolderTitleDraft, setFolderDialog, saveFolder }: FolderDialogProps) {
  return (
<div className="dialog-backdrop"><form className="confirm-dialog folder-dialog" role="dialog" aria-modal="true" aria-labelledby="folder-heading" onSubmit={saveFolder} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setFolderDialog(null); }}>
        <h2 id="folder-heading">{folderDialog.mode === 'create' ? (folderDialog.parentId ? 'Nova subpasta' : 'Nova pasta') : 'Editar pasta'}</h2>
        <label className="create-field-label" htmlFor="folder-title">Nome da pasta *</label>
        <input id="folder-title" autoFocus value={folderTitleDraft} maxLength={60} disabled={saving} placeholder="Introduza o nome da pasta" onChange={(event) => setFolderTitleDraft(event.target.value)} autoComplete="off" />
        <p className="create-hint">As pastas organizam o menu lateral; as tarefas e os projetos não são alterados.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={saving} onClick={() => setFolderDialog(null)}>Cancelar</button><button type="submit" className="primary" disabled={saving || !folderTitleDraft.trim()}>{saving ? 'A guardar…' : 'Salvar'}</button></div>
      </form></div>
  );
}

type DeleteFolderDialogProps = { saving: boolean; folderToDelete: ProjectFolder; setFolderToDelete: Dispatch<SetStateAction<ProjectFolder | null>>; deleteFolder: (folder: ProjectFolder) => Promise<void>; };

export function DeleteFolderDialog({ saving, folderToDelete, setFolderToDelete, deleteFolder }: DeleteFolderDialogProps) {
  return (
<div className="dialog-backdrop"><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-folder-heading" onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setFolderToDelete(null); }}>
        <h2 id="delete-folder-heading">Eliminar pasta?</h2>
        <p>{folderToDelete.title}</p>
        <p className="create-hint">Os projetos e subpastas passam para o nível superior.</p>
        <div className="dialog-actions"><button type="button" className="secondary" autoFocus disabled={saving} onClick={() => setFolderToDelete(null)}>Cancelar</button><button type="button" className="destructive" disabled={saving} onClick={() => void deleteFolder(folderToDelete)}>Eliminar</button></div>
      </div></div>
  );
}

type MoveProjectFolderDialogProps = { saving: boolean; error: string | null; projectFolderTarget: Project; projectFolderChoice: string; setProjectFolderChoice: Dispatch<SetStateAction<string>>; folders: ProjectFolder[]; folderPath: (folder: ProjectFolder) => string; setProjectFolderTarget: Dispatch<SetStateAction<Project | null>>; saveProjectFolder: (event: FormEvent<HTMLFormElement>) => Promise<void>; };

export function MoveProjectFolderDialog({ saving, error, projectFolderTarget, projectFolderChoice, setProjectFolderChoice, folders, folderPath, setProjectFolderTarget, saveProjectFolder }: MoveProjectFolderDialogProps) {
  return (
<div className="dialog-backdrop"><form className="confirm-dialog folder-move-dialog" role="dialog" aria-modal="true" aria-labelledby="move-folder-heading" onSubmit={saveProjectFolder} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setProjectFolderTarget(null); }}>
        <h2 id="move-folder-heading">Mover para pasta</h2>
        <p>{projectFolderTarget.title}</p>
        <label className="create-field-label" htmlFor="project-folder-choice">Pasta</label>
        <select id="project-folder-choice" value={projectFolderChoice} disabled={saving} onChange={(event) => setProjectFolderChoice(event.target.value)}>
          <option value="">Sem pasta (raiz)</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id}>{folderPath(folder)}</option>)}
        </select>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={saving} onClick={() => setProjectFolderTarget(null)}>Cancelar</button><button type="submit" className="primary" disabled={saving}>{saving ? 'A guardar…' : 'Salvar'}</button></div>
      </form></div>
  );
}
