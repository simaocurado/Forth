import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { Project, ProjectFolder } from '../types/project';
import type { SavedView } from '../types/savedView';
import type { Tag } from '../types/tag';
import type { Task } from '../types/task';

export type LineMenuState =
  | { kind: 'project'; project: Project }
  | { kind: 'folder'; folder: ProjectFolder }
  | { kind: 'tag'; tag: Tag }
  | { kind: 'view'; view: SavedView }
  | null;

export function useAppMenus(setError: (error: string | null) => void) {
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [lineMenu, setLineMenu] = useState<LineMenuState>(null);
  const [lineMenuPos, setLineMenuPos] = useState({ top: 0, left: 0 });
  const [notice, setNotice] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState({ views: true, projects: true });
  const [tagsMenuOpen, setTagsMenuOpen] = useState(false);
  const [tagsMenuPos, setTagsMenuPos] = useState({ top: 0, left: 0 });
  const [visibilityMenuOpen, setVisibilityMenuOpen] = useState(false);
  const [visibilityMenuPos, setVisibilityMenuPos] = useState({ top: 0, left: 0 });
  const visibilityMenu = useRef<HTMLDivElement | null>(null);
  const visibilityTrigger = useRef<HTMLButtonElement | null>(null);
  const tagsMenu = useRef<HTMLDivElement | null>(null);
  const tagsTrigger = useRef<HTMLButtonElement | null>(null);
  const lineMenuRef = useRef<HTMLDivElement | null>(null);
  const lineMenuTrigger = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!visibilityMenuOpen) return;
    const closeVisibility = (event: PointerEvent) => {
      const target = event.target as Node;
      if (visibilityMenu.current?.contains(target) || visibilityTrigger.current?.contains(target)) return;
      setVisibilityMenuOpen(false);
    };
    const closeOnKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setVisibilityMenuOpen(false);
        visibilityTrigger.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', closeVisibility, true);
    document.addEventListener('keydown', closeOnKey);
    return () => {
      document.removeEventListener('pointerdown', closeVisibility, true);
      document.removeEventListener('keydown', closeOnKey);
    };
  }, [visibilityMenuOpen]);

  function toggleVisibilityMenu() {
    if (visibilityMenuOpen) {
      setVisibilityMenuOpen(false);
      return;
    }
    const rect = visibilityTrigger.current?.getBoundingClientRect();
    if (!rect) return;
    setVisibilityMenuPos({
      top: rect.bottom + 4,
      left: Math.max(8, Math.min(rect.left - 6, window.innerWidth - 240)),
    });
    setVisibilityMenuOpen(true);
  }

  useEffect(() => {
    if (!tagsMenuOpen) return;
    tagsMenu.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const closeOutside = (event: PointerEvent) => {
      if (!tagsMenu.current?.contains(event.target as Node) && !tagsTrigger.current?.contains(event.target as Node)) setTagsMenuOpen(false);
    };
    const closeOnKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTagsMenuOpen(false);
        tagsTrigger.current?.focus({ preventScroll: true });
      }
    };
    const closeOnMove = () => setTagsMenuOpen(false);
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('keydown', closeOnKey);
    window.addEventListener('resize', closeOnMove);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('keydown', closeOnKey);
      window.removeEventListener('resize', closeOnMove);
    };
  }, [tagsMenuOpen]);

  function toggleTagsMenu() {
    if (tagsMenuOpen) { setTagsMenuOpen(false); return; }
    const rect = tagsTrigger.current?.getBoundingClientRect();
    if (!rect) return;
    setTagsMenuPos({
      top: Math.max(12, Math.min(rect.top, window.innerHeight - 360)),
      left: Math.max(8, Math.min(rect.right + 8, window.innerWidth - 272)),
    });
    setTagsMenuOpen(true);
  }

  useEffect(() => {
    if (!lineMenu) return;
    lineMenuRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const closeLineMenu = (event: PointerEvent) => {
      if (!lineMenuRef.current?.contains(event.target as Node)) setLineMenu(null);
    };
    const closeOnKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLineMenu(null);
        lineMenuTrigger.current?.focus({ preventScroll: true });
      }
    };
    const closeOnMove = () => setLineMenu(null);
    document.addEventListener('pointerdown', closeLineMenu, true);
    document.addEventListener('keydown', closeOnKey);
    window.addEventListener('resize', closeOnMove);
    window.addEventListener('scroll', closeOnMove, true);
    return () => {
      document.removeEventListener('pointerdown', closeLineMenu, true);
      document.removeEventListener('keydown', closeOnKey);
      window.removeEventListener('resize', closeOnMove);
      window.removeEventListener('scroll', closeOnMove, true);
    };
  }, [lineMenu]);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timeout);
  }, [notice]);

  function openLineMenu(
    event: ReactMouseEvent<HTMLButtonElement>,
    target: { kind: 'project'; project: Project } | { kind: 'folder'; folder: ProjectFolder } | { kind: 'tag'; tag: Tag } | { kind: 'view'; view: SavedView },
  ) {
    event.preventDefault();
    event.stopPropagation();
    lineMenuTrigger.current = event.currentTarget;
    const duplicates = (lineMenu?.kind === target.kind
      && ((target.kind === 'project' && lineMenu.kind === 'project' && lineMenu.project.id === target.project.id)
        || (target.kind === 'folder' && lineMenu.kind === 'folder' && lineMenu.folder.id === target.folder.id)
        || (target.kind === 'tag' && lineMenu.kind === 'tag' && lineMenu.tag.id === target.tag.id)
        || (target.kind === 'view' && lineMenu.kind === 'view' && lineMenu.view.id === target.view.id)));
    if (duplicates) {
      setLineMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setLineMenuPos({
      top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 240)),
      left: Math.max(8, Math.min(rect.left - 6, window.innerWidth - 240)),
    });
    setLineMenu(target);
  }

  async function copyContextMarkdown(target: { kind: 'project'; project: Project } | { kind: 'tag'; tag: Tag }) {
    setLineMenu(null);
    try {
      const tasks = target.kind === 'project'
        ? await invoke<Task[]>('list_tasks', { projectId: target.project.id })
        : await invoke<Task[]>('list_tag_tasks', { tagId: target.tag.id });
      if (tasks.length === 0) {
        setNotice('Não há tarefas para copiar.');
        return;
      }
      const title = target.kind === 'project' ? target.project.title : `#${target.tag.title}`;
      const taskIds = new Set(tasks.map((task) => task.id));
      const parents = tasks.filter((task) => !task.parentId || !taskIds.has(task.parentId));
      const lines = [`# ${title}`, ''];
      for (const parent of parents) {
        lines.push(`- [${parent.isDone ? 'x' : ' '}] ${parent.title}`);
        for (const child of tasks.filter((task) => task.parentId === parent.id)) {
          lines.push(`  - [${child.isDone ? 'x' : ' '}] ${child.title}`);
        }
      }
      await navigator.clipboard.writeText(lines.join('\n'));
      setNotice('Lista de tarefas copiada para a área de transferência.');
    } catch (cause) {
      setError(String(cause));
    }
  }

  return {
    sidebarExpanded,
    setSidebarExpanded,
    lineMenu,
    setLineMenu,
    lineMenuPos,
    notice,
    setNotice,
    openGroups,
    setOpenGroups,
    tagsMenuOpen,
    setTagsMenuOpen,
    tagsMenuPos,
    visibilityMenuOpen,
    setVisibilityMenuOpen,
    visibilityMenuPos,
    visibilityMenu,
    visibilityTrigger,
    tagsMenu,
    tagsTrigger,
    lineMenuRef,
    toggleVisibilityMenu,
    toggleTagsMenu,
    openLineMenu,
    copyContextMarkdown,
  };
}
