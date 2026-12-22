import type { Dispatch, SetStateAction } from 'react';
import Icon from '../../components/Icon';
import type { Project, ProjectFolder } from '../../types/project';
import type { SavedView } from '../../types/savedView';
import type { Tag } from '../../types/tag';
import type { Task } from '../../types/task';
import type { ProjectDropTarget } from './useProjects';

type LineMenu = { kind: 'project'; project: Project } | { kind: 'folder'; folder: ProjectFolder } | { kind: 'tag'; tag: Tag } | { kind: 'view'; view: SavedView } | null;

type Props = {
  open: boolean;
  foldersByParent: Map<string, ProjectFolder[]>;
  projectsByFolder: Map<string, Project[]>;
  activeProjectId: string | null;
  isTagView: boolean;
  isTaskView: boolean;
  parentTasks: Task[];
  saving: boolean;
  projectDrop: ProjectDropTarget | null;
  setProjectDrop: Dispatch<SetStateAction<ProjectDropTarget | null>>;
  draggingProjectId: string | null;
  draggingFolderId: string | null;
  setDraggingFolderId: Dispatch<SetStateAction<string | null>>;
  projectPointerRef: { current: { projectId: string; pointerId: number; startX: number; startY: number; dragging: boolean } | null };
  suppressProjectClickRef: { current: boolean };
  draggingFolderRef: { current: string | null };
  expandedFolders: Record<string, boolean>;
  setExpandedFolders: Dispatch<SetStateAction<Record<string, boolean>>>;
  lineMenu: LineMenu;
  openLineMenu: (event: React.MouseEvent<HTMLButtonElement>, target: { kind: 'project'; project: Project } | { kind: 'folder'; folder: ProjectFolder }) => void;
  selectProject: (projectId: string) => Promise<void>;
  showProjectDrop: (target: ProjectDropTarget) => void;
  canMoveFolderInto: (sourceId: string, parentId: string | null) => boolean;
  moveFolderTo: (folderId: string, parentId: string | null, beforeFolderId: string | null) => Promise<void>;
};

export default function ProjectTree({
  open,
  foldersByParent,
  projectsByFolder,
  activeProjectId,
  isTagView,
  isTaskView,
  parentTasks,
  saving,
  projectDrop,
  setProjectDrop,
  draggingProjectId,
  draggingFolderId,
  setDraggingFolderId,
  projectPointerRef,
  suppressProjectClickRef,
  draggingFolderRef,
  expandedFolders,
  setExpandedFolders,
  lineMenu,
  openLineMenu,
  selectProject,
  showProjectDrop,
  canMoveFolderInto,
  moveFolderTo,
}: Props) {
  const INDENT_PER_LEVEL = 22;

  function renderProjectRow(project: Project, depth: number) {
    const isActive = project.id === activeProjectId && !isTagView && isTaskView;
    const dropPosition = projectDrop?.kind === 'project' && projectDrop.projectId === project.id ? projectDrop.position : null;
    return (
      <div
        className={['sidebar-row', dropPosition ? `drop-${dropPosition}` : ''].filter(Boolean).join(' ')}
        key={project.id}
        data-project-drop={project.id}
      >
      <button
        type="button"
        className={['project-link', isActive ? 'active' : '', draggingProjectId === project.id ? 'dragging' : ''].filter(Boolean).join(' ')}
        style={{ paddingLeft: `${17 + depth * INDENT_PER_LEVEL}px` }}
        onPointerDown={(event) => {
          if (saving || event.button !== 0) return;
          suppressProjectClickRef.current = false;
          projectPointerRef.current = { projectId: project.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, dragging: false };
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
        }}
        onClick={() => {
          if (suppressProjectClickRef.current) { suppressProjectClickRef.current = false; return; }
          if (!saving) void selectProject(project.id);
        }}
        aria-current={isActive ? 'page' : undefined}
        aria-disabled={saving || undefined}
        title={project.title}
      >
        <span className="project-icon" style={project.color ? { color: project.color } : undefined}><Icon name={project.icon || 'list_alt'} /></span>
        <span className="sidebar-label">{project.title}</span>
        {isActive && <span className="sidebar-task-count sidebar-label" aria-label={`${parentTasks.length} tarefas`}>{parentTasks.length || ''}</span>}
      </button>
      <button
        type="button"
        className="line-menu-button"
        aria-label={`Opções de ${project.title}`}
        title="Opções do projeto"
        aria-haspopup="menu"
        aria-expanded={lineMenu?.kind === 'project' && lineMenu.project.id === project.id}
        onClick={(event) => openLineMenu(event, { kind: 'project', project })}
      >
        <Icon name="more_vert" />
      </button>
      </div>
    );
  }

  function renderProjectItems(items: Project[], depth: number) {
    return items.map((project) => renderProjectRow(project, depth));
  }

  function renderFolderNode(folder: ProjectFolder, depth: number) {
    const expanded = expandedFolders[folder.id] !== false;
    const childFolders = foldersByParent.get(folder.id) ?? [];
    const childProjects = projectsByFolder.get(folder.id) ?? [];
    return (
      <div className={projectDrop?.kind === 'folder-order' && projectDrop.folderId === folder.id ? `folder-node drop-${projectDrop.position}` : 'folder-node'} key={folder.id}>
        <div
          className={projectDrop?.kind === 'folder' && projectDrop.folderId === folder.id ? 'folder-row drop-inside' : 'folder-row'}
          style={{ paddingLeft: `${8 + depth * INDENT_PER_LEVEL}px` }}
          data-folder-drop={folder.id}
          onDragOver={(event) => {
            const movingFolder = draggingFolderRef.current;
            if (!movingFolder || movingFolder === folder.id) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const relativeY = (event.clientY - rect.top) / rect.height;
            if (relativeY >= .25 && relativeY <= .75 && !canMoveFolderInto(movingFolder, folder.id)) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'move';
            showProjectDrop(relativeY < .25 || relativeY > .75
              ? { kind: 'folder-order', folderId: folder.id, position: relativeY < .25 ? 'before' : 'after' }
              : { kind: 'folder', folderId: folder.id });
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const movingFolder = draggingFolderRef.current;
            if (!movingFolder || movingFolder === folder.id) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const relativeY = (event.clientY - rect.top) / rect.height;
            if (relativeY >= .25 && relativeY <= .75) {
              void moveFolderTo(movingFolder, folder.id, null);
            } else {
              const siblings = foldersByParent.get(folder.parentId ?? 'root') ?? [];
              const index = siblings.findIndex((item) => item.id === folder.id);
              const beforeId = relativeY > .75 ? siblings[index + 1]?.id ?? null : folder.id;
              void moveFolderTo(movingFolder, folder.parentId, beforeId);
            }
          }}
        >
          <button
            type="button"
            className={draggingFolderId === folder.id ? 'folder-toggle dragging' : 'folder-toggle'}
            draggable={!saving}
            onDragStart={(event) => {
              event.stopPropagation();
              event.dataTransfer.setData('text/plain', folder.id);
              event.dataTransfer.effectAllowed = 'move';
              draggingFolderRef.current = folder.id;
              setDraggingFolderId(folder.id);
            }}
            onDragEnd={() => { draggingFolderRef.current = null; setDraggingFolderId(null); setProjectDrop(null); }}
            aria-expanded={expanded}
            onClick={() => setExpandedFolders((current) => ({ ...current, [folder.id]: !expanded }))}
            title={expanded ? `Recolher ${folder.title}` : `Expandir ${folder.title}`}
          >
            <Icon name={expanded ? 'expand_more' : 'chevron_right'} />
            <Icon name={expanded ? 'folder_open' : 'folder'} className="folder-icon" style={folder.color ? { color: folder.color } : undefined} />
            <span className="folder-title">{folder.title}</span>
          </button>
          <button
            type="button"
            className="folder-more"
            onClick={(event) => openLineMenu(event, { kind: 'folder', folder })}
            aria-label={`Opções da pasta ${folder.title}`}
            title="Opções da pasta"
            aria-haspopup="menu"
            aria-expanded={lineMenu?.kind === 'folder' && lineMenu.folder.id === folder.id}
          >
            <Icon name="more_vert" />
          </button>
        </div>
        {expanded && (childFolders.length > 0 || childProjects.length > 0) && (
          <div
            className="folder-children"
            onDragOver={(event) => {
              if (!draggingFolderRef.current) return;
              if (!canMoveFolderInto(draggingFolderRef.current, folder.id)) return;
              event.preventDefault();
              event.stopPropagation();
              event.dataTransfer.dropEffect = 'move';
              showProjectDrop({ kind: 'folder', folderId: folder.id });
            }}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (draggingFolderRef.current) void moveFolderTo(draggingFolderRef.current, folder.id, null);
            }}
          >
            {childFolders.map((child) => renderFolderNode(child, depth + 1))}
            {renderProjectItems(childProjects, depth + 1)}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
        {open && <nav
          id="sidebar-projects"
          aria-label="Projetos"
          data-project-root
          className={projectDrop?.kind === 'root' ? 'project-nav drop-root' : 'project-nav'}
          onDragOver={(event) => {
            if (!draggingFolderRef.current) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            showProjectDrop({ kind: 'root' });
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node)) return;
            setProjectDrop((current) => current?.kind === 'root' ? null : current);
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (draggingFolderRef.current) void moveFolderTo(draggingFolderRef.current, null, null);
          }}
        >
          {(foldersByParent.get('root') ?? []).map((folder) => renderFolderNode(folder, 0))}
          {renderProjectItems(projectsByFolder.get('root') ?? [], 0)}
          {(draggingProjectId || draggingFolderId) && <div className="project-root-drop-zone" onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move'; showProjectDrop({ kind: 'root' }); }} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); if (draggingFolderRef.current) void moveFolderTo(draggingFolderRef.current, null, null); }}><Icon name="drive_file_move" />Mover para Projetos (fora das pastas)</div>}
        </nav>}
    </>
  );
}
