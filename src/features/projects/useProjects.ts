import { useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { INBOX_PROJECT_ID, type Project, type ProjectFolder } from '../../types/project';
import type { Timer } from '../../types/timer';
import { DEFAULT_FOLDER_COLOR, normalizeFolderColor } from './folderColor';

export type ProjectDropTarget =
  | { kind: 'project'; projectId: string; position: 'before' | 'after' }
  | { kind: 'folder'; folderId: string }
  | { kind: 'folder-order'; folderId: string; position: 'before' | 'after' }
  | { kind: 'root' };

function sameProjectDrop(a: ProjectDropTarget | null, b: ProjectDropTarget): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === 'root') return true;
  if (a.kind === 'folder' && b.kind === 'folder') return a.folderId === b.folderId;
  if (a.kind === 'folder-order' && b.kind === 'folder-order') return a.folderId === b.folderId && a.position === b.position;
  return a.kind === 'project' && b.kind === 'project' && a.projectId === b.projectId && a.position === b.position;
}

type Params = {
  saving: boolean;
  setSaving: (value: boolean) => void;
  setError: (error: string | null) => void;
  setTimer: Dispatch<SetStateAction<Timer | null>>;
  setDetailTaskId: Dispatch<SetStateAction<string | null>>;
  setProjectPanel: Dispatch<SetStateAction<'settings' | 'history' | 'metrics' | null>>;
  setDataVersion: Dispatch<SetStateAction<number>>;
  setLineMenu: (value: null) => void;
  setVisibilityMenuOpen: Dispatch<SetStateAction<boolean>>;
  refreshTasks: (projectId: string) => Promise<void>;
  projects: Project[];
  setProjects: Dispatch<SetStateAction<Project[]>>;
  activeProjectId: string | null;
  setActiveProjectId: Dispatch<SetStateAction<string | null>>;
};

export function useProjects({
  saving,
  setSaving,
  setError,
  setTimer,
  setDetailTaskId,
  setProjectPanel,
  setDataVersion,
  setLineMenu,
  setVisibilityMenuOpen,
  refreshTasks,
  projects,
  setProjects,
  activeProjectId,
  setActiveProjectId,
}: Params) {
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [projectTitle, setProjectTitle] = useState('');
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [projectBacklog, setProjectBacklog] = useState(false);
  const [folderDialog, setFolderDialog] = useState<{ mode: 'create'; parentId: string | null } | { mode: 'edit'; folder: ProjectFolder } | null>(null);
  const [folderTitleDraft, setFolderTitleDraft] = useState('');
  const [folderColorDraft, setFolderColorDraft] = useState(DEFAULT_FOLDER_COLOR);
  const [folderToDelete, setFolderToDelete] = useState<ProjectFolder | null>(null);
  const [projectFolderTarget, setProjectFolderTarget] = useState<Project | null>(null);
  const [projectFolderChoice, setProjectFolderChoice] = useState('');
  const [draggingProjectId, setDraggingProjectId] = useState<string | null>(null);
  const projectPointerRef = useRef<{ projectId: string; pointerId: number; startX: number; startY: number; dragging: boolean } | null>(null);
  const suppressProjectClickRef = useRef(false);
  const [draggingFolderId, setDraggingFolderId] = useState<string | null>(null);
  const draggingFolderRef = useRef<string | null>(null);
  const [projectDialogFolderId, setProjectDialogFolderId] = useState<string | null>(null);
  const [projectDrop, setProjectDrop] = useState<ProjectDropTarget | null>(null);
  const [projectToRename, setProjectToRename] = useState<Project | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const activeProject = projects.find((project) => project.id === activeProjectId);

  const { foldersByParent, projectsByFolder } = useMemo(() => {
    const folderMap = new Map<string, ProjectFolder[]>();
    for (const folder of folders) {
      const key = folder.parentId ?? 'root';
      const group = folderMap.get(key) ?? [];
      group.push(folder);
      folderMap.set(key, group);
    }
    for (const group of folderMap.values()) group.sort((a, b) => a.orderKey - b.orderKey || a.title.localeCompare(b.title));
    const projectMap = new Map<string, typeof projects>();
    for (const project of projects) {
      if (project.id === INBOX_PROJECT_ID || project.isHiddenFromMenu) continue;
      const key = project.folderId ?? 'root';
      const group = projectMap.get(key) ?? [];
      group.push(project);
      projectMap.set(key, group);
    }
    return { foldersByParent: folderMap, projectsByFolder: projectMap };
  }, [folders, projects]);

  async function addProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!projectTitle.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      let project = await invoke<Project>('create_project', { title: projectTitle });
      if (projectBacklog) project = await invoke<Project>('set_project_backlog_enabled', { projectId: project.id, enabled: true });
      if (projectDialogFolderId) {
        project = await invoke<Project>('set_project_folder', { projectId: project.id, folderId: projectDialogFolderId });
        setExpandedFolders((current) => ({ ...current, [projectDialogFolderId]: true }));
      }
      await invoke<string>('set_active_project', { projectId: project.id });
      setProjects((current) => [...current, project]);
      setProjectTitle('');
      setProjectBacklog(false);
      setProjectDialogFolderId(null);
      setProjectDialogOpen(false);
      setActiveProjectId(project.id);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }


  async function renameProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!projectToRename || saving || !renameTitle.trim()) return;
    if (renameTitle.trim() === projectToRename.title) {
      setProjectToRename(null);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await invoke<Project>('rename_project', {
        projectId: projectToRename.id,
        title: renameTitle,
      });
      setProjects((current) => current.map((project) => project.id === updated.id ? updated : project));
      setProjectToRename(null);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }


  async function deleteProject(project: Project) {
    if (saving || project.id === INBOX_PROJECT_ID) return;
    setSaving(true);
    setError(null);
    try {
      await invoke<boolean>('delete_project', { projectId: project.id });
      setProjects((current) => current.filter((item) => item.id !== project.id));
      if (activeProjectId === project.id) setActiveProjectId(INBOX_PROJECT_ID);
      setDetailTaskId(null);
      setProjectPanel(null);
      setProjectToDelete(null);
      setDataVersion((version) => version + 1);
      void invoke<Timer | null>('get_timer').then(setTimer).catch((cause: unknown) => setError(String(cause)));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }


  async function toggleProjectBacklog() {
    if (!activeProject || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await invoke<Project>('set_project_backlog_enabled', {
        projectId: activeProject.id,
        enabled: !activeProject.isEnableBacklog,
      });
      setProjects((current) => current.map((project) => project.id === updated.id ? updated : project));
      await refreshTasks(activeProject.id);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }


  async function toggleProjectVisibility(project: Project) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await invoke<Project>('set_project_hidden', {
        projectId: project.id,
        hidden: !project.isHiddenFromMenu,
      });
      setProjects((current) => current.map((item) => item.id === updated.id ? updated : item));
      setVisibilityMenuOpen(false);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }


  function showProjectDrop(target: ProjectDropTarget) {
    setProjectDrop((current) => sameProjectDrop(current, target) ? current : target);
  }


  function openCreateFolder(parentId: string | null) {
    setError(null);
    setFolderTitleDraft('');
    setFolderColorDraft(DEFAULT_FOLDER_COLOR);
    setFolderDialog({ mode: 'create', parentId });
  }

  function openEditFolder(folder: ProjectFolder) {
    setError(null);
    setFolderTitleDraft(folder.title);
    setFolderColorDraft(normalizeFolderColor(folder.color));
    setFolderDialog({ mode: 'edit', folder });
  }

  function folderPath(folder: ProjectFolder) {
    const names = [folder.title];
    const seen = new Set<string>();
    let parentId = folder.parentId;
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = folders.find((item) => item.id === parentId);
      if (!parent) break;
      names.unshift(parent.title);
      parentId = parent.parentId;
    }
    return names.join(' / ');
  }

  async function saveFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!folderDialog || saving) return;
    const title = folderTitleDraft.trim();
    if (!title) return;
    setSaving(true);
    setError(null);
    try {
      if (folderDialog.mode === 'create') {
        const created = await invoke<ProjectFolder>('create_project_folder', {
          title,
          parentId: folderDialog.parentId,
          color: folderColorDraft,
        });
        setFolders((current) => [...current, created]);
        setExpandedFolders((current) => ({ ...current, [created.parentId ?? 'root']: true }));
      } else {
        const updated = await invoke<ProjectFolder>('update_project_folder', {
          folderId: folderDialog.folder.id,
          title,
          color: folderColorDraft,
        });
        setFolders((current) => current.map((folder) => folder.id === updated.id ? updated : folder));
      }
      setFolderDialog(null);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function deleteFolder(folder: ProjectFolder) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await invoke<boolean>('delete_project_folder', { folderId: folder.id });
      setFolders((current) => current
        .filter((item) => item.id !== folder.id)
        .map((item) => item.parentId === folder.id ? { ...item, parentId: folder.parentId } : item));
      setProjects((current) => current.map((project) => project.folderId === folder.id
        ? { ...project, folderId: folder.parentId }
        : project));
      setFolderToDelete(null);
      setFolderDialog(null);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function saveProjectFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!projectFolderTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await invoke<Project>('set_project_folder', {
        projectId: projectFolderTarget.id,
        folderId: projectFolderChoice || null,
      });
      setProjects((current) => current.map((project) => project.id === updated.id ? updated : project));
      if (updated.folderId) {
        const opened: Record<string, boolean> = {};
        let cursor: string | null = updated.folderId;
        while (cursor) {
          opened[cursor] = true;
          cursor = folders.find((folder) => folder.id === cursor)?.parentId ?? null;
        }
        setExpandedFolders((current) => ({ ...current, ...opened }));
      }
      setProjectFolderTarget(null);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function moveProjectTo(projectId: string, folderId: string | null, beforeProjectId: string | null) {
    setError(null);
    try {
      const updated = await invoke<Project[]>('move_project', { projectId, folderId, beforeProjectId });
      setProjects(updated);
      if (folderId) {
        const opened: Record<string, boolean> = {};
        let cursor: string | null = folderId;
        while (cursor) {
          opened[cursor] = true;
          cursor = folders.find((folder) => folder.id === cursor)?.parentId ?? null;
        }
        setExpandedFolders((current) => ({ ...current, ...opened }));
      }
    } catch (cause) {
      setError(String(cause));
    } finally {
      projectPointerRef.current = null;
      setDraggingProjectId(null);
      setProjectDrop(null);
    }
  }


  useEffect(() => {
    function targetAt(x: number, y: number): ProjectDropTarget | null {
      const drag = projectPointerRef.current;
      if (!drag) return null;
      const element = document.elementFromPoint(x, y);
      if (!element) return null;
      const folderElement = element.closest<HTMLElement>('[data-folder-drop]');
      if (folderElement?.dataset.folderDrop) return { kind: 'folder', folderId: folderElement.dataset.folderDrop };
      const projectElement = element.closest<HTMLElement>('[data-project-drop]');
      if (projectElement?.dataset.projectDrop) {
        if (projectElement.dataset.projectDrop === drag.projectId) return null;
        const rect = projectElement.getBoundingClientRect();
        return { kind: 'project', projectId: projectElement.dataset.projectDrop, position: y < rect.top + rect.height / 2 ? 'before' : 'after' };
      }
      if (element.closest('[data-project-root]')) return { kind: 'root' };
      return null;
    }
    function finishProjectPointerDrag(event: PointerEvent, cancelled: boolean) {
      const drag = projectPointerRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.dragging) { projectPointerRef.current = null; return; }
      suppressProjectClickRef.current = true;
      const target = cancelled ? null : targetAt(event.clientX, event.clientY);
      projectPointerRef.current = null;
      if (!target) { setDraggingProjectId(null); setProjectDrop(null); return; }
      if (target.kind === 'folder') { void moveProjectTo(drag.projectId, target.folderId, null); return; }
      if (target.kind === 'root') { void moveProjectTo(drag.projectId, null, null); return; }
      if (target.kind === 'project') {
        const project = projects.find((item) => item.id === target.projectId);
        if (!project) { setDraggingProjectId(null); setProjectDrop(null); return; }
        const folderId = project.folderId ?? null;
        const siblings = projectsByFolder.get(folderId ?? 'root') ?? [];
        const index = siblings.findIndex((item) => item.id === project.id);
        const beforeId = target.position === 'after' ? siblings[index + 1]?.id ?? null : project.id;
        void moveProjectTo(drag.projectId, folderId, beforeId);
        return;
      }
      setDraggingProjectId(null);
      setProjectDrop(null);
    }
    function handlePointerMove(event: PointerEvent) {
      const drag = projectPointerRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.dragging) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
        drag.dragging = true;
        setLineMenu(null);
        setDraggingProjectId(drag.projectId);
      }
      const target = targetAt(event.clientX, event.clientY);
      setProjectDrop((current) => {
        if (!target) return null;
        if (current && JSON.stringify(current) === JSON.stringify(target)) return current;
        return target;
      });
    }
    function handlePointerUp(event: PointerEvent) { finishProjectPointerDrag(event, false); }
    function handlePointerCancel(event: PointerEvent) { finishProjectPointerDrag(event, true); }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && projectPointerRef.current?.dragging) {
        projectPointerRef.current = null;
        setDraggingProjectId(null);
        setProjectDrop(null);
      }
    }
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [projects, projectsByFolder]);


  function canMoveFolderInto(sourceId: string, parentId: string | null) {
    let cursor = parentId;
    const visited = new Set<string>();
    while (cursor) {
      if (cursor === sourceId || visited.has(cursor)) return false;
      visited.add(cursor);
      cursor = folders.find((folder) => folder.id === cursor)?.parentId ?? null;
    }
    return true;
  }


  async function moveFolderTo(folderId: string, parentId: string | null, beforeFolderId: string | null) {
    if (!canMoveFolderInto(folderId, parentId)) return;
    setError(null);
    try {
      const updated = await invoke<ProjectFolder[]>('move_project_folder', { folderId, parentId, beforeFolderId });
      setFolders(updated);
      if (parentId) setExpandedFolders((current) => ({ ...current, [parentId]: true }));
    } catch (cause) {
      setError(String(cause));
    } finally {
      draggingFolderRef.current = null;
      setDraggingFolderId(null);
      setProjectDrop(null);
    }
  }


  return {
    folders,
    setFolders,
    expandedFolders,
    setExpandedFolders,
    projectTitle,
    setProjectTitle,
    projectDialogOpen,
    setProjectDialogOpen,
    projectBacklog,
    setProjectBacklog,
    folderDialog,
    setFolderDialog,
    folderTitleDraft,
    setFolderTitleDraft,
    folderColorDraft,
    setFolderColorDraft,
    folderToDelete,
    setFolderToDelete,
    projectFolderTarget,
    setProjectFolderTarget,
    projectFolderChoice,
    setProjectFolderChoice,
    draggingProjectId,
    projectPointerRef,
    suppressProjectClickRef,
    draggingFolderId,
    setDraggingFolderId,
    draggingFolderRef,
    setProjectDialogFolderId,
    projectDrop,
    setProjectDrop,
    projectToRename,
    setProjectToRename,
    projectToDelete,
    setProjectToDelete,
    renameTitle,
    setRenameTitle,
    foldersByParent,
    projectsByFolder,
    addProject,
    renameProject,
    deleteProject,
    toggleProjectBacklog,
    toggleProjectVisibility,
    showProjectDrop,
    openCreateFolder,
    openEditFolder,
    folderPath,
    saveFolder,
    deleteFolder,
    saveProjectFolder,
    canMoveFolderInto,
    moveFolderTo,
  };
}
