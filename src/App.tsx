import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isTauri, invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import TaskRow from './TaskRow';
import SearchView from './SearchView';
import SettingsView, { type ThemePreference } from './SettingsView';
import PlannerView from './PlannerView';
import ScheduleView from './ScheduleView';
import HabitsView from './HabitsView';
import Icon from './Icon';
import type { Task } from './types/task';
import type { Tag } from './types/tag';
import type { Timer } from './types/timer';
import type { TaskTimeEntry } from './types/taskTime';
import type { WorklogEntry } from './types/worklog';
import type { BackupFile, BackupSummary, ImportSummary } from './types/backup';
import type { TaskSearchResponse, TaskSearchResult } from './types/search';
import { INBOX_PROJECT_ID, type Project, type ProjectFolder } from './types/project';
import { formatDuration, localDayBounds, logicalDayKey } from './date';

const TODAY_CONTEXT_ID = 'TODAY';

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeTagId, setActiveTagId] = useState<string | null>(null);
  const [isSearchView, setIsSearchView] = useState(false);
  const [isTimeView, setIsTimeView] = useState(false);
  const [isSettingsView, setIsSettingsView] = useState(false);
  const [planningView, setPlanningView] = useState<'none' | 'planner' | 'schedule' | 'habits'>('none');
  const [theme, setTheme] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('forth-theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark';
  });
  const [worklogDay, setWorklogDay] = useState<string | null>(null);
  const [worklog, setWorklog] = useState<WorklogEntry[]>([]);
  const [worklogLoading, setWorklogLoading] = useState(false);
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [backupLoading, setBackupLoading] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupFile | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [backupFormat, setBackupFormat] = useState<'forth' | 'origin'>('forth');
  const [tagsManagerOpen, setTagsManagerOpen] = useState(false);
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null);
  const [dayStart, setDayStart] = useState('00:00');
  const [nowMs, setNowMs] = useState(Date.now);
  const todayDay = logicalDayKey(new Date(nowMs), dayStart);
  const [projectTitle, setProjectTitle] = useState('');
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [projectBacklog, setProjectBacklog] = useState(false);
  const [tagDialogOpen, setTagDialogOpen] = useState(false);
  const [tagTitle, setTagTitle] = useState('');
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [viewTitle, setViewTitle] = useState('');
  const [viewLayout, setViewLayout] = useState<'list' | 'board'>('list');
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [folderDialog, setFolderDialog] = useState<{ mode: 'create'; parentId: string | null } | { mode: 'edit'; folder: ProjectFolder } | null>(null);
  const [folderTitleDraft, setFolderTitleDraft] = useState('');
  const [folderToDelete, setFolderToDelete] = useState<ProjectFolder | null>(null);
  const [projectFolderTarget, setProjectFolderTarget] = useState<Project | null>(null);
  const [projectFolderChoice, setProjectFolderChoice] = useState('');
  const [draggingProjectId, setDraggingProjectId] = useState<string | null>(null);
  const draggingProjectRef = useRef<string | null>(null);
  const [projectDrop, setProjectDrop] = useState<
    | { kind: 'project'; projectId: string; position: 'before' | 'after' }
    | { kind: 'folder'; folderId: string }
    | { kind: 'root' }
    | null
  >(null);
  const [openGroups, setOpenGroups] = useState({ views: true, projects: true, tags: true });
  const [visibilityMenuOpen, setVisibilityMenuOpen] = useState(false);
  const [visibilityMenuPos, setVisibilityMenuPos] = useState({ top: 0, left: 0 });
  const [projectToRename, setProjectToRename] = useState<Project | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [taskToEditNotes, setTaskToEditNotes] = useState<Task | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [taskToTag, setTaskToTag] = useState<Task | null>(null);
  const [newTagTitle, setNewTagTitle] = useState('');
  const [timer, setTimer] = useState<Timer | null>(null);
  const [clockMs, setClockMs] = useState(Date.now);
  const [dayTime, setDayTime] = useState<Record<string, number>>({});
  const [notesDraft, setNotesDraft] = useState('');
  const [undoTask, setUndoTask] = useState<Task | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [searchResponse, setSearchResponse] = useState<TaskSearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [pendingFocusTaskId, setPendingFocusTaskId] = useState<string | null>(null);
  const [subtaskParentId, setSubtaskParentId] = useState<string | null>(null);
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const subtaskOrigin = useRef<HTMLLIElement | null>(null);
  const subtaskInput = useRef<HTMLInputElement | null>(null);
  const taskInput = useRef<HTMLInputElement | null>(null);
  const headerActions = useRef<HTMLDetailsElement | null>(null);
  const visibilityMenu = useRef<HTMLDivElement | null>(null);
  const visibilityTrigger = useRef<HTMLButtonElement | null>(null);
  const desktop = isTauri();
  const macDesktop = desktop && /Macintosh|Mac OS X/.test(navigator.userAgent);
  const { parentTasks, childrenByParent } = useMemo(() => {
    const parents: Task[] = [];
    const children = new Map<string, Task[]>();
    const visibleIds = new Set(tasks.map((task) => task.id));
    for (const task of tasks) {
      if (task.parentId && visibleIds.has(task.parentId)) {
        const siblings = children.get(task.parentId) ?? [];
        siblings.push(task);
        children.set(task.parentId, siblings);
      } else {
        parents.push(task);
      }
    }
    return { parentTasks: parents, childrenByParent: children };
  }, [tasks]);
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
  const activeProject = projects.find((project) => project.id === activeProjectId);
  const activeTag = tags.find((tag) => tag.id === activeTagId) ?? null;
  const regularParents = parentTasks.filter((task) => !task.isBacklog);
  const backlogParents = parentTasks.filter((task) => task.isBacklog);
  const isTodayView = activeProjectId === TODAY_CONTEXT_ID && activeTag === null;
  const isTagView = activeTag !== null;
  const shownWorklogDay = worklogDay ?? todayDay;
  const movableTodayCount = parentTasks.filter((task) => !task.isDone).length;
  const isTaskView = !isSearchView && !isTimeView && !isSettingsView && planningView === 'none';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('forth-theme', theme);
    if (desktop) void getCurrentWindow().setTheme(theme === 'system' ? null : theme).catch((cause: unknown) => setError(String(cause)));
  }, [theme, desktop]);

  function openAddTask() {
    setAddTaskOpen(true);
    requestAnimationFrame(() => taskInput.current?.focus());
  }

  useEffect(() => {
    setAddTaskOpen(false);
    setTitle('');
    headerActions.current?.removeAttribute('open');
  }, [activeProjectId, activeTagId, isSearchView, isTimeView, isSettingsView, planningView]);

  useEffect(() => {
    const closeMenu = (event: PointerEvent) => {
      if (!headerActions.current?.contains(event.target as Node)) headerActions.current?.removeAttribute('open');
    };
    document.addEventListener('pointerdown', closeMenu);
    return () => document.removeEventListener('pointerdown', closeMenu);
  }, []);

  useEffect(() => {
    if (!visibilityMenuOpen) return;
    const closeVisibility = (event: PointerEvent) => {
      const target = event.target as Node;
      if (visibilityMenu.current?.contains(target) || visibilityTrigger.current?.contains(target)) return;
      setVisibilityMenuOpen(false);
    };
    const closeOnMove = () => setVisibilityMenuOpen(false);
    document.addEventListener('pointerdown', closeVisibility, true);
    window.addEventListener('resize', closeOnMove);
    window.addEventListener('scroll', closeOnMove, true);
    return () => {
      document.removeEventListener('pointerdown', closeVisibility, true);
      window.removeEventListener('resize', closeOnMove);
      window.removeEventListener('scroll', closeOnMove, true);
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

  const loadTasks = useCallback(async (projectId: string): Promise<Task[]> => {
    if (activeTagId) {
      return invoke<Task[]>('list_tag_tasks', { tagId: activeTagId });
    }
    if (projectId === TODAY_CONTEXT_ID) {
      return invoke<Task[]>('list_today_tasks', { day: todayDay, ...localDayBounds(todayDay, dayStart) });
    }
    return invoke<Task[]>('list_tasks', { projectId });
  }, [activeTagId, todayDay, dayStart]);
  const refreshTasks = useCallback(async (projectId: string) => {
    setTasks(await loadTasks(projectId));
  }, [loadTasks]);

  useEffect(() => {
    const updateToday = () => setNowMs(Date.now());
    const timer = window.setInterval(updateToday, 60_000);
    document.addEventListener('visibilitychange', updateToday);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', updateToday);
    };
  }, []);

  useEffect(() => {
    if (!desktop) {
      setLoading(false);
      return;
    }

    let active = true;
    Promise.all([
      invoke<Project[]>('list_projects'),
      invoke<ProjectFolder[]>('list_project_folders'),
      invoke<string>('get_active_project'),
      invoke<string>('get_day_start'),
      invoke<Tag[]>('list_tags'),
      invoke<Timer | null>('get_timer'),
      invoke<string | null>('get_active_tag'),
    ])
      .then(([loadedProjects, loadedFolders, selectedId, loadedDayStart, loadedTags, loadedTimer, loadedTag]) => {
        if (!active) return;
        setProjects(loadedProjects);
        setFolders(loadedFolders);
        setDayStart(loadedDayStart);
        setTags(loadedTags);
        setTimer(loadedTimer);
        setActiveProjectId(selectedId);
        setActiveTagId(loadedTag && loadedTags.some((tag) => tag.id === loadedTag) ? loadedTag : null);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(String(cause));
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [desktop]);

  useEffect(() => {
    if (!desktop || !activeProjectId) return;

    let active = true;
    setLoading(true);
    loadTasks(activeProjectId)
      .then((result) => {
        if (active) setTasks(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(String(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [desktop, activeProjectId, activeTagId, loadTasks, dataVersion]);

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    invoke<TaskTimeEntry[]>('list_time_for_day', { day: todayDay })
      .then((entries) => {
        if (!active) return;
        setDayTime(Object.fromEntries(entries.map((entry) => [entry.taskId, entry.ms])));
      })
      .catch(() => {
        if (active) setDayTime({});
      });
    return () => { active = false; };
  }, [desktop, todayDay, tasks]);

  useEffect(() => {
    if (!desktop || !isTimeView) return;
    let active = true;
    setWorklogLoading(true);
    invoke<WorklogEntry[]>('list_worklog', { day: shownWorklogDay })
      .then((rows) => {
        if (active) setWorklog(rows);
      })
      .catch((cause: unknown) => {
        if (active) setError(String(cause));
      })
      .finally(() => {
        if (active) setWorklogLoading(false);
      });
    return () => { active = false; };
  }, [desktop, isTimeView, shownWorklogDay, tasks]);

  useEffect(() => {
    if (!timer) return;
    setClockMs(Date.now());
    const tick = window.setInterval(() => setClockMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [timer]);

  useEffect(() => {
    if (!undoTask) return;
    const timer = window.setTimeout(() => setUndoTask(null), 5000);
    return () => window.clearTimeout(timer);
  }, [undoTask]);

  useEffect(() => {
    if (!desktop || !isSearchView) return;
    const query = searchQuery.trim();
    if (!query) {
      setError(null);
      setSearchResponse(null);
      setSearchLoading(false);
      return;
    }
    let active = true;
    setError(null);
    setSearchResponse(null);
    setSearchLoading(true);
    const timer = window.setTimeout(() => {
      invoke<TaskSearchResponse>('search_tasks', { query, includeCompleted })
        .then((response) => { if (active) setSearchResponse(response); })
        .catch((cause: unknown) => { if (active) setError(String(cause)); })
        .finally(() => { if (active) setSearchLoading(false); });
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [desktop, isSearchView, searchQuery, includeCompleted]);

  useEffect(() => {
    if (!pendingFocusTaskId || loading) return;
    const row = document.getElementById(`task-${pendingFocusTaskId}`);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.focus();
    } else {
      setError('A tarefa deixou de estar disponível neste projeto.');
    }
    setPendingFocusTaskId(null);
  }, [pendingFocusTaskId, loading, tasks]);

  async function runChange(change: () => Promise<unknown>): Promise<boolean> {
    if (!activeProjectId) return false;
    setSaving(true);
    setError(null);
    try {
      await change();
      await refreshTasks(activeProjectId);
      return true;
    } catch (cause) {
      setError(String(cause));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || saving || !activeProjectId) return;

    await runChange(async () => {
      if (activeTag) {
        const created = await invoke<Task>('create_task', { title, projectId: INBOX_PROJECT_ID });
        await invoke<Task>('set_task_tags', { id: created.id, tagIds: [activeTag.id] });
      } else if (activeProjectId === TODAY_CONTEXT_ID) {
        await invoke<Task>('create_task_for_today', { title, day: todayDay });
      } else {
        await invoke<Task>('create_task', { title, projectId: activeProjectId });
      }
      setTitle('');
    });
  }

  function createSubtask(parentId: string, subtaskTitle: string): Promise<Task> {
    return activeProjectId === TODAY_CONTEXT_ID
      ? invoke<Task>('create_subtask_for_today', { parentId, title: subtaskTitle, day: todayDay })
      : invoke<Task>('create_subtask', { parentId, title: subtaskTitle });
  }

  function openSubtaskDraft(task: Task, origin: HTMLLIElement) {
    if (saving) return;
    const parentId = task.parentId ?? task.id;
    subtaskOrigin.current = origin;
    if (subtaskParentId === parentId) {
      if (subtaskTitle.trim()) {
        void runChange(() => createSubtask(parentId, subtaskTitle))
          .then((saved) => {
            if (saved) setSubtaskTitle('');
            requestAnimationFrame(() => subtaskInput.current?.focus());
          });
      } else {
        subtaskInput.current?.focus();
      }
      return;
    }
    setSubtaskParentId(parentId);
    setSubtaskTitle('');
  }

  function cancelSubtaskDraft(restoreFocus = false) {
    setSubtaskParentId(null);
    setSubtaskTitle('');
    if (restoreFocus) requestAnimationFrame(() => subtaskOrigin.current?.focus());
  }

  async function addSubtask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subtaskParentId || !subtaskTitle.trim() || saving) return;
    const parentId = subtaskParentId;
    const title = subtaskTitle;
    if (await runChange(() => createSubtask(parentId, title))) {
      setSubtaskTitle('');
    }
  }

  async function addProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!projectTitle.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      let project = await invoke<Project>('create_project', { title: projectTitle });
      if (projectBacklog) project = await invoke<Project>('set_project_backlog_enabled', { projectId: project.id, enabled: true });
      await invoke<string>('set_active_project', { projectId: project.id });
      setProjects((current) => [...current, project]);
      setProjectTitle('');
      setProjectBacklog(false);
      setProjectDialogOpen(false);
      setActiveProjectId(project.id);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function addTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tagTitle.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const tag = await invoke<Tag>('create_tag', { title: tagTitle });
      setTags((current) => [...current, tag].sort((a, b) => a.title.localeCompare(b.title, 'pt-PT')));
      setTagTitle('');
      setTagDialogOpen(false);
      selectTag(tag.id);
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

  function selectTag(tagId: string) {
    setIsTimeView(false);
    setIsSettingsView(false);
    setPlanningView('none');
    setSubtaskParentId(null);
    setSubtaskTitle('');
    setActiveTagId(tagId);
    setIsSearchView(false);
    invoke<string | null>('set_active_tag', { tagId }).catch((cause: unknown) => setError(String(cause)));
  }

  function clearActiveTag() {
    setActiveTagId(null);
    invoke<string | null>('set_active_tag', { tagId: null }).catch((cause: unknown) => setError(String(cause)));
  }

  async function selectProject(projectId: string) {
    if (saving) return;
    setIsTimeView(false);
    setIsSettingsView(false);
    setPlanningView('none');
    clearActiveTag();
    if (projectId === activeProjectId) {
      setIsSearchView(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await invoke<string>('set_active_project', { projectId });
      setSubtaskParentId(null);
      setSubtaskTitle('');
      setActiveProjectId(projectId);
      setIsSearchView(false);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function openSearchResult(result: TaskSearchResult) {
    if (saving) return;
    setIsTimeView(false);
    setIsSettingsView(false);
    setPlanningView('none');
    clearActiveTag();
    if (result.projectId === activeProjectId) {
      setPendingFocusTaskId(result.id);
      setIsSearchView(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await invoke<string>('set_active_project', { projectId: result.projectId });
      setLoading(true);
      setPendingFocusTaskId(result.id);
      setActiveProjectId(result.projectId);
      setIsSearchView(false);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function restoreSearchResult(result: TaskSearchResult) {
    if (saving) return;
    setIsTimeView(false);
    setIsSettingsView(false);
    setPlanningView('none');
    clearActiveTag();
    setSaving(true);
    setError(null);
    try {
      await invoke<Task>('restore_task', { id: result.id });
      if (result.projectId === activeProjectId) {
        setLoading(true);
        await refreshTasks(result.projectId);
        setLoading(false);
      } else {
        await invoke<string>('set_active_project', { projectId: result.projectId });
        setLoading(true);
        setActiveProjectId(result.projectId);
      }
      setPendingFocusTaskId(result.id);
      setIsSearchView(false);
    } catch (cause) {
      setLoading(false);
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    const openSearch = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'f' || !event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea'))) return;
      event.preventDefault();
      if (isSearchView) {
        document.getElementById('global-search')?.focus();
      } else if (!saving && desktop) {
        setIsSettingsView(false);
        setIsTimeView(false);
        setPlanningView('none');
        setIsSearchView(true);
      }
    };
    window.addEventListener('keydown', openSearch);
    return () => window.removeEventListener('keydown', openSearch);
  }, [isSearchView, saving, desktop]);

  async function updateTitle(id: string, newTitle: string) {
    return runChange(() => invoke<Task>('update_task_title', { id, title: newTitle }));
  }

  async function setDone(id: string, isDone: boolean) {
    await runChange(() => invoke<Task>('set_task_done', { id, isDone }));
  }

  async function setDueDay(id: string, dueDay: string | null) {
    await runChange(() => invoke<Task>('set_task_due_day', { id, dueDay }));
  }

  async function setDueWithTime(id: string, dueWithTime: number | null) {
    await runChange(() => invoke<Task>('set_task_due_with_time', { id, dueWithTime }));
  }

  async function setTimeEstimate(id: string, timeEstimate: number | null) {
    await runChange(() => invoke<Task>('set_time_estimate', { id, timeEstimate }));
  }

  async function scheduleForToday(id: string) {
    await runChange(() => invoke<Task>('schedule_task_for_today', {
      id,
      day: todayDay,
      ...localDayBounds(todayDay, dayStart),
    }));
  }

  async function changeDayStart(time: string) {
    if (!time || time === dayStart || saving) return;
    const previous = dayStart;
    setDayStart(time);
    setSaving(true);
    setError(null);
    try {
      await invoke<string>('set_day_start', { time });
      setNowMs(Date.now());
    } catch (cause) {
      setDayStart(previous);
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function moveTask(id: string, direction: 'up' | 'down' | 'top' | 'bottom') {
    await runChange(() => activeProjectId === TODAY_CONTEXT_ID
      ? invoke<boolean>('move_today_task', { id, direction, day: todayDay, ...localDayBounds(todayDay, dayStart) })
      : invoke<boolean>('move_task', { id, direction }));
  }

  async function setTaskBacklog(id: string, isBacklog: boolean) {
    await runChange(() => invoke<Task>('set_task_backlog', { id, isBacklog }));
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

  function openCreateFolder(parentId: string | null) {
    setError(null);
    setFolderTitleDraft('');
    setFolderDialog({ mode: 'create', parentId });
  }

  function openEditFolder(folder: ProjectFolder) {
    setError(null);
    setFolderTitleDraft(folder.title);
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
        });
        setFolders((current) => [...current, created]);
        setExpandedFolders((current) => ({ ...current, [created.parentId ?? 'root']: true }));
      } else {
        const updated = await invoke<ProjectFolder>('rename_project_folder', {
          folderId: folderDialog.folder.id,
          title,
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
      draggingProjectRef.current = null;
      setDraggingProjectId(null);
      setProjectDrop(null);
    }
  }

  async function duplicateTask(id: string) {
    await runChange(() => invoke<Task>('duplicate_task', { id }));
  }

  async function moveTaskToProject(id: string, targetProjectId: string) {
    if (await runChange(() => invoke<Task>('move_task_to_project', { id, targetProjectId }))) {
      requestAnimationFrame(() => document.getElementById('task-title')?.focus());
    }
  }

  async function promoteSubtask(id: string) {
    await runChange(() => invoke<Task>('promote_subtask', { id }));
  }

  async function nestTask(id: string, parentId: string) {
    await runChange(() => invoke<Task>('nest_task', { id, parentId }));
  }

  async function startTimer(id: string) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      setTimer(await invoke<Timer>('start_timer', { id, day: todayDay }));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function stopTimer() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      setTimer(null);
      await invoke<Task | null>('stop_timer', { day: todayDay, dayStartMs: localDayBounds(todayDay, dayStart).startMs });
      if (activeProjectId) await refreshTasks(activeProjectId);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!taskToDelete) return;
    const task = taskToDelete;
    setTaskToDelete(null);
    if (timer?.taskId === task.id) {
      await stopTimer();
    }
    await runChange(async () => {
      await invoke<Task>('delete_task', { id: task.id });
      setUndoTask(task);
    });
  }

  async function restoreDeleted() {
    if (!undoTask) return;
    const id = undoTask.id;
    await runChange(async () => {
      await invoke<Task>('restore_task', { id });
      setUndoTask(null);
    });
  }

  async function setTaskTags(task: Task, tagIds: string[]) {
    setSaving(true);
    setError(null);
    try {
      const updated = await invoke<Task>('set_task_tags', { id: task.id, tagIds });
      setTaskToTag(updated);
      if (activeProjectId) await refreshTasks(activeProjectId);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function addTagFromDialog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taskToTag || saving || !newTagTitle.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const tag = await invoke<Tag>('create_tag', { title: newTagTitle });
      setTags((current) => [...current, tag].sort((left, right) => left.title.localeCompare(right.title, 'pt-PT')));
      setNewTagTitle('');
      await setTaskTags(taskToTag, [...taskToTag.tags.map((item) => item.id), tag.id]);
    } catch (cause) {
      setError(String(cause));
      setSaving(false);
    }
  }

  function openTagsManager() {
    setError(null);
    setTagToDelete(null);
    setTagDrafts(Object.fromEntries(tags.map((tag) => [tag.id, tag.title])));
    setTagsManagerOpen(true);
  }

  async function renameTag(tag: Tag) {
    const draft = tagDrafts[tag.id]?.trim() ?? '';
    if (!draft || draft === tag.title || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await invoke<Tag>('rename_tag', { id: tag.id, title: draft });
      setTags((current) =>
        current
          .map((item) => (item.id === updated.id ? updated : item))
          .sort((left, right) => left.title.localeCompare(right.title, 'pt-PT')),
      );
      setTagDrafts((current) => ({ ...current, [updated.id]: updated.title }));
      if (activeProjectId) await refreshTasks(activeProjectId);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteTag() {
    if (!tagToDelete || saving) return;
    const tag = tagToDelete;
    setSaving(true);
    setError(null);
    try {
      await invoke<void>('delete_tag', { id: tag.id });
      setTags((current) => current.filter((item) => item.id !== tag.id));
      setTagDrafts((current) => {
        const next = { ...current };
        delete next[tag.id];
        return next;
      });
      setTagToDelete(null);
      if (activeTagId === tag.id) {
        setActiveTagId(null);
      }
      setDataVersion((version) => version + 1);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function exportBackup() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const summary = await invoke<BackupSummary>('export_backup');
      setBackupStatus(
        `Backup ${summary.name} criado (${summary.tasks} tarefas, ${summary.projects} projetos, ${summary.tags} etiquetas).`,
      );
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function openBackups() {
    setBackupsOpen(true);
    setRestoreTarget(null);
    setBackupLoading(true);
    setError(null);
    try {
      setBackups(await invoke<BackupFile[]>('list_backups'));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBackupLoading(false);
    }
  }

  async function restoreBackup(file: BackupFile) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const summary = await invoke<ImportSummary>(
        backupFormat === 'origin' ? 'import_super_productivity_backup' : 'import_backup',
        { name: file.name },
      );
      const [nextProjects, nextFolders, nextActive, nextDayStart, nextTags, nextTimer] = await Promise.all([
        invoke<Project[]>('list_projects'),
        invoke<ProjectFolder[]>('list_project_folders'),
        invoke<string>('get_active_project'),
        invoke<string>('get_day_start'),
        invoke<Tag[]>('list_tags'),
        invoke<Timer | null>('get_timer'),
      ]);
      setProjects(nextProjects);
      setFolders(nextFolders);
      setActiveProjectId(nextActive);
      setDayStart(nextDayStart);
      setTags(nextTags);
      setTimer(nextTimer);
      setActiveTagId(null);
      setIsTimeView(false);
      setIsSettingsView(false);
      setPlanningView('none');
      setIsSearchView(false);
      setRestoreTarget(null);
      setBackupsOpen(false);
      setDataVersion((version) => version + 1);
      setBackupStatus(
        `Backup ${backupFormat === 'origin' ? 'importado da origem' : 'restaurado'}: ${summary.tasks} tarefas, ${summary.projects} projetos, ${summary.tags} etiquetas.` +
          (summary.skipped.length > 0 ? ` Modelos ignorados: ${summary.skipped.join(', ')}.` : '') +
          (summary.safetyCopy ? ` Cópia de segurança: ${summary.safetyCopy}.` : ''),
      );
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function saveNotes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taskToEditNotes || saving) return;
    if (notesDraft === taskToEditNotes.notes) {
      setTaskToEditNotes(null);
      return;
    }
    if (await runChange(() => invoke<Task>('set_task_notes', { id: taskToEditNotes.id, notes: notesDraft }))) {
      setTaskToEditNotes(null);
    }
  }

  function renderProjectRow(project: Project, depth: number) {
    const isActive = project.id === activeProjectId && !isTagView && isTaskView;
    const dropPosition = projectDrop?.kind === 'project' && projectDrop.projectId === project.id ? projectDrop.position : null;
    return (
      <div
        key={project.id}
        role="button"
        tabIndex={0}
        draggable={!saving}
        className={['project-link', isActive ? 'active' : '', draggingProjectId === project.id ? 'dragging' : '', dropPosition ? `drop-${dropPosition}` : ''].filter(Boolean).join(' ')}
        style={{ paddingLeft: `${17 + depth * 14}px` }}
        onClick={() => { if (!saving) void selectProject(project.id); }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (!saving) void selectProject(project.id);
          }
        }}
        aria-current={isActive ? 'page' : undefined}
        aria-disabled={saving || undefined}
        title={project.title}
        onDragStart={(event) => {
          event.dataTransfer.setData('text/plain', project.id);
          event.dataTransfer.effectAllowed = 'move';
          draggingProjectRef.current = project.id;
          setDraggingProjectId(project.id);
        }}
        onDragEnd={() => { draggingProjectRef.current = null; setDraggingProjectId(null); setProjectDrop(null); }}
        onDragOver={(event) => {
          if (!draggingProjectRef.current || draggingProjectRef.current === project.id) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          const rect = event.currentTarget.getBoundingClientRect();
          setProjectDrop({
            kind: 'project',
            projectId: project.id,
            position: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after',
          });
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node)) return;
          setProjectDrop((current) => current?.kind === 'project' && current.projectId === project.id ? null : current);
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const movingId = draggingProjectRef.current ?? event.dataTransfer.getData('text/plain');
          if (!movingId || movingId === project.id) return;
          const targetFolder = project.folderId ?? null;
          const siblings = projectsByFolder.get(targetFolder ?? 'root') ?? [];
          const index = siblings.findIndex((item) => item.id === project.id);
          const beforeId = dropPosition === 'after' ? siblings[index + 1]?.id ?? null : project.id;
          void moveProjectTo(movingId, targetFolder, beforeId);
        }}
      >
        <span className="project-icon"><Icon name="list_alt" /></span>
        <span className="sidebar-label">{project.title}</span>
        {isActive && <span className="sidebar-task-count sidebar-label" aria-label={`${parentTasks.length} tarefas`}>{parentTasks.length || ''}</span>}
      </div>
    );
  }

  function renderFolderNode(folder: ProjectFolder, depth: number) {
    const expanded = expandedFolders[folder.id] !== false;
    const childFolders = foldersByParent.get(folder.id) ?? [];
    const childProjects = projectsByFolder.get(folder.id) ?? [];
    return (
      <div className="folder-node" key={folder.id}>
        <div
          className={projectDrop?.kind === 'folder' && projectDrop.folderId === folder.id ? 'folder-row drop-inside' : 'folder-row'}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          onDragOver={(event) => {
            if (!draggingProjectRef.current) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'move';
            setProjectDrop({ kind: 'folder', folderId: folder.id });
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node)) return;
            setProjectDrop((current) => current?.kind === 'folder' && current.folderId === folder.id ? null : current);
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const movingId = draggingProjectRef.current ?? event.dataTransfer.getData('text/plain');
            if (movingId) void moveProjectTo(movingId, folder.id, null);
          }}
        >
          <button
            type="button"
            className="folder-toggle"
            aria-expanded={expanded}
            onClick={() => setExpandedFolders((current) => ({ ...current, [folder.id]: !expanded }))}
            title={expanded ? `Recolher ${folder.title}` : `Expandir ${folder.title}`}
          >
            <Icon name={expanded ? 'expand_more' : 'chevron_right'} />
            <Icon name={expanded ? 'folder_open' : 'folder'} className="folder-icon" />
            <span className="folder-title">{folder.title}</span>
          </button>
          <button
            type="button"
            className="folder-more"
            onClick={() => openEditFolder(folder)}
            aria-label={`Configurações da pasta ${folder.title}`}
            title="Configurações da pasta"
          >
            <Icon name="more_vert" />
          </button>
        </div>
        {expanded && (childFolders.length > 0 || childProjects.length > 0) && (
          <div
            className="folder-children"
            onDragOver={(event) => {
              if (!draggingProjectRef.current) return;
              event.preventDefault();
              event.stopPropagation();
              event.dataTransfer.dropEffect = 'move';
              setProjectDrop({ kind: 'folder', folderId: folder.id });
            }}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const movingId = draggingProjectRef.current ?? event.dataTransfer.getData('text/plain');
              if (movingId) void moveProjectTo(movingId, folder.id, null);
            }}
          >
            {childFolders.map((child) => renderFolderNode(child, depth + 1))}
            {childProjects.map((project) => renderProjectRow(project, depth + 1))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={sidebarExpanded ? 'app-shell' : 'app-shell sidebar-collapsed'}>
      {macDesktop && <div className="window-drag-region" data-tauri-drag-region aria-hidden="true" />}
      <aside className={sidebarExpanded ? 'project-sidebar expanded' : 'project-sidebar'} aria-label="Projetos">
        <button className="sidebar-toggle" type="button" onClick={() => setSidebarExpanded((open) => !open)} aria-label={sidebarExpanded ? 'Recolher navegação' : 'Expandir navegação'} aria-expanded={sidebarExpanded}>
          <img className="app-logo" src="/forth-logo.png" alt="" />
          <span className="sidebar-label app-name">Forth</span>
          <Icon name={sidebarExpanded ? 'chevron_left' : 'chevron_right'} className="sidebar-chevron" />
        </button>
        <nav aria-label="Vistas principais" className="primary-nav">
          {desktop && (
            <button type="button" className={isTodayView && isTaskView ? 'project-link active' : 'project-link'} onClick={() => void selectProject(TODAY_CONTEXT_ID)} disabled={saving} aria-current={isTodayView && isTaskView ? 'page' : undefined} aria-label="Hoje" title="Hoje">
              <span className="project-icon"><Icon name="wb_sunny" /></span>
              <span className="sidebar-label">Hoje</span>
            </button>
          )}
          {projects.filter((project) => project.id === INBOX_PROJECT_ID && !project.isHiddenFromMenu).map((project) => (
            <button
              key={project.id}
              type="button"
              className={project.id === activeProjectId && !isTagView && isTaskView ? 'project-link active' : 'project-link'}
              onClick={() => void selectProject(project.id)}
              disabled={saving}
              aria-current={project.id === activeProjectId && !isTagView && isTaskView ? 'page' : undefined}
              aria-label={project.id === INBOX_PROJECT_ID ? 'Caixa de entrada' : project.title}
              title={project.id === INBOX_PROJECT_ID ? 'Caixa de entrada' : project.title}
            >
              <span className="project-icon"><Icon name="inbox" /></span>
              <span className="sidebar-label">{project.id === INBOX_PROJECT_ID ? 'Caixa de entrada' : project.title}</span>
              {project.id === activeProjectId && !isTagView && isTaskView && <span className="sidebar-task-count sidebar-label" aria-label={`${parentTasks.length} tarefas`}>{parentTasks.length || ''}</span>}
            </button>
          ))}
          {desktop && <button type="button" className={planningView === 'planner' ? 'project-link active' : 'project-link'} onClick={() => { setPlanningView('planner'); setIsSearchView(false); setIsTimeView(false); setIsSettingsView(false); }} disabled={saving} aria-current={planningView === 'planner' ? 'page' : undefined} title="Planeador"><span className="project-icon"><Icon name="edit_calendar" /></span><span className="sidebar-label">Planeador</span></button>}
          {desktop && <button type="button" className={planningView === 'schedule' ? 'project-link active' : 'project-link'} onClick={() => { setPlanningView('schedule'); setIsSearchView(false); setIsTimeView(false); setIsSettingsView(false); }} disabled={saving} aria-current={planningView === 'schedule' ? 'page' : undefined} title="Horário"><span className="project-icon"><Icon name="schedule" /></span><span className="sidebar-label">Horário</span></button>}
          {desktop && <button type="button" className={planningView === 'habits' ? 'project-link active' : 'project-link'} onClick={() => { setPlanningView('habits'); setIsSearchView(false); setIsTimeView(false); setIsSettingsView(false); }} disabled={saving} aria-current={planningView === 'habits' ? 'page' : undefined} title="Hábitos"><span className="project-icon"><Icon name="heart_check" /></span><span className="sidebar-label">Hábitos</span></button>}
        </nav>
        <div className="sidebar-group-label first sidebar-label">
          <button type="button" className="sidebar-group-toggle" aria-expanded={openGroups.views} aria-controls="sidebar-views" onClick={() => setOpenGroups((value) => ({ ...value, views: !value.views }))}><Icon name={openGroups.views ? 'expand_more' : 'chevron_right'} /><span>Vistas</span></button>
          <span className="sidebar-group-tools"><button type="button" className="sidebar-group-action always" onClick={() => { setError(null); setViewDialogOpen(true); }} aria-label="Nova vista" title="Nova vista"><Icon name="add" /></button></span>
        </div>
        {openGroups.views && <nav id="sidebar-views" aria-label="Vistas personalizadas" className="view-nav" />}
        <div className="sidebar-group-label sidebar-label">
          <button type="button" className="sidebar-group-toggle" aria-expanded={openGroups.projects} aria-controls="sidebar-projects" onClick={() => { setVisibilityMenuOpen(false); setOpenGroups((value) => ({ ...value, projects: !value.projects })); }}><Icon name={openGroups.projects ? 'expand_more' : 'chevron_right'} /><span>Projetos</span></button>
          <span className="sidebar-group-tools"><button type="button" ref={visibilityTrigger} className="sidebar-group-action always" onClick={toggleVisibilityMenu} aria-label="Mostrar ou ocultar projetos" title="Mostrar ou ocultar projetos" aria-haspopup="menu" aria-expanded={visibilityMenuOpen}><Icon name="visibility" /></button><button type="button" className="sidebar-group-action" disabled={saving} onClick={() => openCreateFolder(null)} aria-label="Criar pasta" title="Criar pasta"><Icon name="create_new_folder" /></button><button type="button" className="sidebar-group-action always" disabled={saving} onClick={() => { setError(null); setProjectDialogOpen(true); }} aria-label="Criar projeto" title="Criar projeto"><Icon name="add" /></button></span>
        </div>
        {visibilityMenuOpen && createPortal(
          <div className="sidebar-visibility-menu" ref={visibilityMenu} role="menu" aria-label="Mostrar ou ocultar projetos" style={{ top: visibilityMenuPos.top, left: visibilityMenuPos.left }}>
            {projects.map((project) => (
              <button
                key={project.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={!project.isHiddenFromMenu}
                className={project.isHiddenFromMenu ? 'sidebar-visibility-item hidden' : 'sidebar-visibility-item'}
                onClick={() => void toggleProjectVisibility(project)}
                disabled={saving}
              >
                <Icon name={project.isHiddenFromMenu ? 'visibility_off' : 'visibility'} />
                <Icon name={project.id === INBOX_PROJECT_ID ? 'inbox' : 'list_alt'} className="sidebar-visibility-project-icon" />
                <span>{project.id === INBOX_PROJECT_ID ? 'Caixa de entrada' : project.title}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
        {openGroups.projects && <nav
          id="sidebar-projects"
          aria-label="Projetos"
          className={projectDrop?.kind === 'root' ? 'project-nav drop-root' : 'project-nav'}
          onDragOver={(event) => {
            if (!draggingProjectRef.current) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            setProjectDrop({ kind: 'root' });
          }}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node)) return;
            setProjectDrop((current) => current?.kind === 'root' ? null : current);
          }}
          onDrop={(event) => {
            event.preventDefault();
            const movingId = draggingProjectRef.current ?? event.dataTransfer.getData('text/plain');
            if (movingId) void moveProjectTo(movingId, null, null);
          }}
        >
          {(foldersByParent.get('root') ?? []).map((folder) => renderFolderNode(folder, 0))}
          {(projectsByFolder.get('root') ?? []).map((project) => renderProjectRow(project, 0))}
        </nav>}
        <div className="sidebar-group-label sidebar-label">
          <button type="button" className="sidebar-group-toggle" aria-expanded={openGroups.tags} aria-controls="sidebar-tags" onClick={() => setOpenGroups((value) => ({ ...value, tags: !value.tags }))}><Icon name={openGroups.tags ? 'expand_more' : 'chevron_right'} /><span>Tag</span></button>
          <span className="sidebar-group-tools"><button type="button" className="sidebar-group-action" disabled aria-label="Pastas de tags ainda indisponíveis" title="Pastas de tags ainda indisponíveis"><Icon name="create_new_folder" /></button><button type="button" className="sidebar-group-action always" disabled={saving} onClick={() => { setError(null); setTagDialogOpen(true); }} aria-label="Criar tag" title="Criar tag"><Icon name="add" /></button></span>
        </div>
        {desktop && openGroups.tags && (
          <nav id="sidebar-tags" aria-label="Etiquetas" className="tag-sidebar">
            {tags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className={tag.id === activeTagId && isTaskView ? 'project-link active' : 'project-link'}
                onClick={() => selectTag(tag.id)}
                disabled={saving}
                aria-current={tag.id === activeTagId && isTaskView ? 'page' : undefined}
                aria-label={`Etiqueta ${tag.title}`}
                title={tag.title}
              >
                <span className="project-icon"><Icon name="label" /></span>
                <span className="sidebar-label">{tag.title}</span>
              </button>
            ))}
          </nav>
        )}
        {desktop && (
          <nav aria-label="Ferramentas" className="sidebar-footer">
            <button type="button" className={isSearchView ? 'project-link active' : 'project-link'} onClick={() => { setIsTimeView(false); setIsSettingsView(false); setPlanningView('none'); if (isSearchView) document.getElementById('global-search')?.focus(); else setIsSearchView(true); }} disabled={saving} aria-current={isSearchView ? 'page' : undefined} title="Pesquisa (Shift+F)">
              <span className="project-icon"><Icon name="search" /></span><span className="sidebar-label">Pesquisar</span>
            </button>
            <button type="button" className={isTimeView ? 'project-link active' : 'project-link'} onClick={() => { setIsTimeView(true); setIsSearchView(false); setIsSettingsView(false); setPlanningView('none'); }} disabled={saving} aria-current={isTimeView ? 'page' : undefined} title="Tempo">
              <span className="project-icon"><Icon name="timer" /></span><span className="sidebar-label">Tempo</span>
            </button>
            <button type="button" className={isSettingsView ? 'project-link active' : 'project-link'} onClick={() => { setIsSettingsView(true); setIsSearchView(false); setIsTimeView(false); setPlanningView('none'); }} disabled={saving} aria-current={isSettingsView ? 'page' : undefined} title="Configurações">
              <span className="project-icon"><Icon name="settings" /></span><span className="sidebar-label">Configurações</span>
            </button>
          </nav>
        )}
      </aside>
    <main>
      <header className="main-header" onMouseDown={(event) => {
        if (!macDesktop || event.button !== 0 || (event.target as HTMLElement).closest('button, input, summary, details, a')) return;
        void getCurrentWindow().startDragging();
      }}>
        <span className={isTaskView && !isTagView && activeProject?.id === INBOX_PROJECT_ID ? 'header-context-icon inbox-icon' : isTaskView && !isTagView && activeProject ? 'header-context-icon project-context-icon' : 'header-context-icon'}><Icon name={planningView === 'planner' ? 'edit_calendar' : planningView === 'schedule' ? 'schedule' : planningView === 'habits' ? 'heart_check' : isSettingsView ? 'settings' : isSearchView ? 'search' : isTimeView ? 'timer' : isTagView ? 'label' : isTodayView ? 'wb_sunny' : 'inbox'} /></span>
        <h1>{planningView === 'planner' ? 'Planeador' : planningView === 'schedule' ? 'Horário' : planningView === 'habits' ? 'Hábitos' : isSettingsView ? 'Configurações globais' : isSearchView ? 'Pesquisa' : isTimeView ? 'Tempo' : isTagView ? activeTag.title : isTodayView ? 'Hoje' : activeProject?.id === INBOX_PROJECT_ID ? 'Caixa de entrada' : activeProject?.title ?? 'A carregar…'}</h1>
        {desktop && isTaskView && !isTagView && (
          <details ref={headerActions} className="header-actions" onKeyDown={(event) => { if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); } }}>
            <summary aria-label="Opções da vista" title="Opções da vista">⋮</summary>
            <div className="header-actions-menu">
              {activeProject && activeProject.id !== INBOX_PROJECT_ID && <button type="button" disabled={saving} onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setError(null); setRenameTitle(activeProject.title); setProjectToRename(activeProject); }}>Renomear projeto</button>}
              {activeProject && activeProject.id !== INBOX_PROJECT_ID && <button type="button" disabled={saving} onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setError(null); setProjectFolderChoice(activeProject.folderId ?? ''); setProjectFolderTarget(activeProject); }}>Mover para pasta…</button>}
              {activeProject && <button type="button" disabled={saving} onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); void toggleProjectBacklog(); }}>{activeProject.isEnableBacklog ? 'Desativar backlog' : 'Ativar backlog'}</button>}
              {isTodayView && <label className="day-start-control" htmlFor="day-start">Início do dia<input id="day-start" type="time" value={dayStart} disabled={loading || saving} onChange={(event) => void changeDayStart(event.target.value)} /></label>}
            </div>
          </details>
        )}
        <span className="header-spacer" />
        {desktop && <div className="header-quick-actions" aria-label="Ações rápidas">
          <button type="button" className="header-play" disabled={!timer || saving} onClick={() => void stopTimer()} aria-label={timer ? 'Parar contagem' : 'Sem contagem ativa'} title={timer ? 'Parar contagem' : 'Sem contagem ativa'}><Icon name={timer ? 'pause' : 'play_arrow'} /></button>
          <button type="button" className="header-add-task" onClick={openAddTask} disabled={!isTaskView || loading || saving} aria-label="Adicionar tarefa" aria-controls={addTaskOpen ? 'task-create-form' : undefined} aria-expanded={addTaskOpen} title="Adicionar tarefa"><Icon name="add" /></button>
          <span className="header-future-action" role="img" aria-label="Notificações ainda indisponíveis" title="Notificações ainda indisponíveis"><Icon name="notifications_off" /></span>
          <span className="header-future-action" role="img" aria-label="Favoritos ainda indisponíveis" title="Favoritos ainda indisponíveis"><Icon name="star" /></span>
          <button type="button" className="header-tool" onClick={() => { setIsTimeView(true); setIsSearchView(false); setIsSettingsView(false); setPlanningView('none'); }} aria-label="Abrir registo de tempo" title="Registo de tempo"><Icon name="schedule" /></button>
          <span className="header-future-action" role="img" aria-label="Sincronização ainda indisponível" title="Sincronização ainda indisponível"><Icon name="hub" /></span>
          <span className="header-future-action" role="img" aria-label="Notas independentes ainda indisponíveis" title="Notas independentes ainda indisponíveis"><Icon name="notes" /></span>
        </div>}
      </header>

      <div className={isSettingsView ? 'work-view settings-work-view' : planningView === 'planner' ? 'work-view planner-work-view' : planningView === 'schedule' ? 'work-view schedule-work-view' : planningView === 'habits' ? 'work-view habits-work-view' : 'work-view'}>

      {!desktop && (
        <p className="notice" role="status">
          Abre a aplicação com <code>npm run tauri dev</code> para usar o backend Rust.
        </p>
      )}

      {desktop && isTaskView && addTaskOpen && (
        <form id="task-create-form" onSubmit={addTask} className="task-form">
          <label htmlFor="task-title" className="visually-hidden">Nova tarefa</label>
          <div className="task-form-row">
            <span className="new-task-plus" aria-hidden="true">＋</span>
            <input
              id="task-title"
              ref={taskInput}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Escape') { setTitle(''); setAddTaskOpen(false); } }}
              placeholder={isTagView ? `Adicionar tarefa com #${activeTag.title}` : isTodayView ? 'Adicionar tarefa para hoje' : 'Adicionar tarefa'}
              autoComplete="off"
            />
            <button type="submit" disabled={loading || saving || !title.trim()}>
              {saving ? 'A guardar…' : 'Adicionar'}
            </button>
          </div>
        </form>
      )}

      {error && <p role="alert" className="error">{error}</p>}

      {desktop && isTimeView && (
        <section className="worklog-view" aria-label="Registo de tempo">
          <div className="worklog-controls">
            <label htmlFor="worklog-day">Dia</label>
            <input
              id="worklog-day"
              type="date"
              value={shownWorklogDay}
              onChange={(event) => { if (event.target.value) setWorklogDay(event.target.value); }}
            />
            {worklogDay && worklogDay !== todayDay && (
              <button type="button" className="secondary" onClick={() => setWorklogDay(null)}>Hoje</button>
            )}
            <span className="worklog-total">
              Total: {formatDuration(worklog.reduce((sum, entry) => sum + entry.ms, 0))}
            </span>
          </div>
          {worklogLoading ? (
            <p className="search-message" role="status">A carregar registo…</p>
          ) : worklog.length === 0 ? (
            <p className="empty">Sem tempo registado neste dia.</p>
          ) : (
            <ul className="worklog-list">
              {worklog.map((entry) => (
                <li key={entry.taskId}>
                  <span className={entry.isDeleted ? 'worklog-title is-deleted' : 'worklog-title'}>{entry.title}</span>
                  <span className="worklog-project">{entry.projectTitle}{entry.isDeleted && ' · Eliminada'}</span>
                  <span className="worklog-duration">{formatDuration(entry.ms)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {desktop && isSearchView && (
        <SearchView
          query={searchQuery}
          onQueryChange={setSearchQuery}
          includeCompleted={includeCompleted}
          onIncludeCompletedChange={setIncludeCompleted}
          response={searchResponse}
          loading={searchLoading}
          onOpenResult={(result) => void openSearchResult(result)}
          onOpenProject={(project) => void selectProject(project.id)}
          onRestoreResult={(result) => void restoreSearchResult(result)}
        />
      )}

      {desktop && isSettingsView && <SettingsView theme={theme} onThemeChange={setTheme} onExportBackup={() => void exportBackup()} onOpenBackups={() => void openBackups()} onOpenTagsManager={openTagsManager} backupStatus={backupStatus} />}

      {desktop && planningView === 'planner' && <PlannerView todayDay={todayDay} dayStart={dayStart} refreshKey={dataVersion} onOpenTask={(task) => { void selectProject(task.projectId).then(() => setPendingFocusTaskId(task.id)); }} />}
      {desktop && planningView === 'schedule' && <ScheduleView todayDay={todayDay} dayStart={dayStart} refreshKey={dataVersion} onOpenTask={(task) => { void selectProject(task.projectId).then(() => setPendingFocusTaskId(task.id)); }} />}
      {desktop && planningView === 'habits' && <HabitsView todayDay={todayDay} />}

      {desktop && isTaskView && !isTagView && activeProject?.isEnableBacklog && <h2 className="list-section-heading">Tarefas</h2>}

      {isTaskView && <section aria-label="Lista de tarefas">
        {loading ? (
          <p>A carregar tarefas…</p>
        ) : tasks.length === 0 && isTodayView ? (
          <div className="today-empty">
            <div className="today-empty-orb" aria-hidden="true" />
            <h2>Nenhuma tarefa planeada</h2>
            <p>Hoje mostra o que planeia fazer hoje. Adicione aqui uma tarefa<br className="wide-only" /> ou planeie uma a partir da sua Caixa de entrada.</p>
            <button type="button" onClick={openAddTask}>＋ Adicione mais</button>
          </div>
        ) : tasks.length === 0 ? (
          <p className="empty">
            {isTagView
              ? `Ainda não há tarefas com a etiqueta #${activeTag.title}.`
              : isTodayView
                ? 'Ainda não tens tarefas para hoje.'
                : 'Ainda não há tarefas neste projeto. Use o + no cabeçalho para adicionar.'}
          </p>
        ) : (
          <ul className="task-list">
            {parentTasks.flatMap((parent, parentIndex) => {
              const children = childrenByParent.get(parent.id) ?? [];
              const rows = [parent, ...children].map((task, index) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  disabled={saving}
                  canMoveUp={isTagView ? false : isTodayView ? index === 0 && !task.isDone && parentIndex > 0 : (index === 0 ? (!task.isDone || task.isBacklog) && parentIndex > 0 && parentTasks[parentIndex - 1].isBacklog === task.isBacklog : index > 1)}
                  canMoveDown={isTagView ? false : isTodayView ? index === 0 && !task.isDone && parentIndex < movableTodayCount - 1 : (index === 0 ? (!task.isDone || task.isBacklog) && parentIndex < parentTasks.length - 1 && parentTasks[parentIndex + 1].isBacklog === task.isBacklog : index < children.length)}
                  canAddSubtask={!parent.isDone && !(index === 0 && task.parentId !== null)}
                  isNested={index > 0}
                  projectTitle={isTodayView || isTagView ? projects.find((project) => project.id === task.projectId)?.title : undefined}
                  todayDay={todayDay}
                  onSetDueDay={setDueDay}
                  onScheduleForToday={scheduleForToday}
                  onSetDueWithTime={setDueWithTime}
                  onSetTimeEstimate={setTimeEstimate}
                  backlogEnabled={activeProject?.isEnableBacklog ?? false}
                  onSetBacklog={setTaskBacklog}
                  onUpdateTitle={updateTitle}
                  onSetDone={setDone}
                  onMoveTask={moveTask}
                  onDuplicateTask={duplicateTask}
                  availableProjects={projects.filter((project) => project.id !== task.projectId)}
                  nestTargets={parentTasks.filter((candidate) => !candidate.parentId && !candidate.isDone && candidate.id !== task.id && candidate.projectId === task.projectId)}
                  onMoveToProject={moveTaskToProject}
                  onPromoteSubtask={promoteSubtask}
                  onNestTask={nestTask}
                  onRequestDelete={setTaskToDelete}
                  onRequestNotes={(selectedTask) => { setError(null); setNotesDraft(selectedTask.notes); setTaskToEditNotes(selectedTask); }}
                  onRequestTags={(selectedTask) => { setError(null); setNewTagTitle(''); setTaskToTag(selectedTask); }}
                  timerRunning={timer?.taskId === task.id}
                  elapsedMs={timer?.taskId === task.id ? Math.max(0, clockMs - timer.startedAt) : 0}
                  todayMs={dayTime[task.id] ?? 0}
                  onStartTimer={startTimer}
                  onStopTimer={stopTimer}
                  onRequestAddSubtask={openSubtaskDraft}
                />
              ));
              if (subtaskParentId === parent.id) {
                rows.push(
                  <li className="subtask-draft" key={`draft-${parent.id}`}>
                    <form onSubmit={addSubtask}>
                      <input
                        ref={subtaskInput}
                        autoFocus
                        className="e2e-add-subtask-input"
                        aria-label={`Nova subtarefa de ${parent.title}`}
                        value={subtaskTitle}
                        onChange={(event) => setSubtaskTitle(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault();
                            cancelSubtaskDraft(true);
                          }
                        }}
                        onBlur={() => {
                          if (!subtaskTitle.trim()) cancelSubtaskDraft();
                        }}
                        placeholder="Adicionar subtarefa"
                      />
                    </form>
                  </li>,
                );
              }
              if (!isTodayView && !isTagView && activeProject?.isEnableBacklog && parent.isBacklog && parentIndex === regularParents.length) {
                rows.unshift(<li className="backlog-heading" key="backlog-heading">Backlog</li>);
              }
              return rows;
            })}
          </ul>
        )}
        {!isTagView && activeProject?.isEnableBacklog && backlogParents.length === 0 && !loading && (
          <p className="backlog-empty">Backlog vazio.</p>
        )}
      </section>}

      {projectDialogOpen && <div className="dialog-backdrop"><form className="confirm-dialog create-project-dialog" role="dialog" aria-modal="true" aria-labelledby="create-project-heading" onSubmit={addProject} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setProjectDialogOpen(false); }}>
        <h2 id="create-project-heading">Criar Projeto</h2>
        <label className="create-field-label" htmlFor="project-title">Nome do Projeto *</label>
        <input id="project-title" autoFocus value={projectTitle} maxLength={60} disabled={saving} onChange={(event) => setProjectTitle(event.target.value)} autoComplete="off" />
        <p className="create-field-caption">Cor do tema</p><span className="create-color-swatch" aria-label="Cor predefinida do projeto" />
        <label className="create-option"><input type="checkbox" checked={projectBacklog} disabled={saving} onChange={(event) => setProjectBacklog(event.target.checked)} />Habilitar Backlog do Projeto</label>
        <p className="create-hint">Ícone, cor personalizada e colaboração ainda não estão disponíveis.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={saving} onClick={() => setProjectDialogOpen(false)}>Cancelar</button><button type="submit" className="primary" disabled={saving || !projectTitle.trim()}>{saving ? 'A guardar…' : 'Salvar'}</button></div>
      </form></div>}

      {tagDialogOpen && <div className="dialog-backdrop"><form className="confirm-dialog create-tag-dialog" role="dialog" aria-modal="true" aria-labelledby="create-tag-heading" onSubmit={addTag} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setTagDialogOpen(false); }}>
        <h2 id="create-tag-heading">Criar tag</h2>
        <label className="create-field-label" htmlFor="create-tag-title">Nome da tag *</label>
        <input id="create-tag-title" autoFocus value={tagTitle} maxLength={60} disabled={saving} onChange={(event) => setTagTitle(event.target.value)} autoComplete="off" />
        <p className="create-field-caption">Cor</p><span className="create-color-swatch tag-color" aria-label="Cor predefinida da tag" />
        <p className="create-hint">Ícone e cor personalizada ainda não estão disponíveis.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={saving} onClick={() => setTagDialogOpen(false)}>Cancelar</button><button type="submit" className="primary" disabled={saving || !tagTitle.trim()}>{saving ? 'A guardar…' : 'Salvar'}</button></div>
      </form></div>}

      {viewDialogOpen && <div className="dialog-backdrop"><div className="confirm-dialog create-view-dialog" role="dialog" aria-modal="true" aria-labelledby="create-view-heading" onKeyDown={(event) => { if (event.key === 'Escape') setViewDialogOpen(false); }}>
        <h2 id="create-view-heading">Nova vista</h2>
        <label className="visually-hidden" htmlFor="create-view-title">Título</label><input id="create-view-title" autoFocus value={viewTitle} onChange={(event) => setViewTitle(event.target.value)} placeholder="Título" />
        <div className="view-layout-row"><span>Disposição</span><div role="group" aria-label="Disposição"><button type="button" className={viewLayout === 'list' ? 'selected' : ''} onClick={() => setViewLayout('list')}><Icon name="view_list" /> Lista</button><button type="button" className={viewLayout === 'board' ? 'selected' : ''} onClick={() => setViewLayout('board')}><Icon name="view_kanban" /> Quadro</button></div></div>
        <div className="view-section-head"><h3>Secções</h3><button type="button" disabled title="As secções serão disponibilizadas com o modelo de vistas">Adicionar secção</button></div>
        <div className="view-section-preview"><span>Regras</span><p>Sem regras, esta vista mostra todas as tarefas dos projetos.</p></div>
        <p className="create-hint">Ainda não é possível guardar vistas e regras. Este editor é uma prévia.</p>
        <div className="dialog-actions"><button type="button" className="secondary" onClick={() => setViewDialogOpen(false)}>Cancelar</button><button type="button" className="primary" disabled title="Guardar vistas ainda não está disponível">Salvar</button></div>
      </div></div>}

      {folderDialog && <div className="dialog-backdrop"><form className="confirm-dialog folder-dialog" role="dialog" aria-modal="true" aria-labelledby="folder-heading" onSubmit={saveFolder} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setFolderDialog(null); }}>
        <h2 id="folder-heading">{folderDialog.mode === 'create' ? (folderDialog.parentId ? 'Nova subpasta' : 'Nova pasta') : 'Configurações da pasta'}</h2>
        <label className="create-field-label" htmlFor="folder-title">Nome da pasta *</label>
        <input id="folder-title" autoFocus value={folderTitleDraft} maxLength={60} disabled={saving} placeholder="Introduza o nome da pasta" onChange={(event) => setFolderTitleDraft(event.target.value)} autoComplete="off" />
        {folderDialog.mode === 'edit' && (
          <div className="folder-dialog-extra">
            <button type="button" className="secondary" disabled={saving} onClick={() => openCreateFolder(folderDialog.folder.id)}>Nova subpasta</button>
            <button type="button" className="destructive" disabled={saving} onClick={() => { setFolderToDelete(folderDialog.folder); setFolderDialog(null); }}>Excluir</button>
          </div>
        )}
        <p className="create-hint">As pastas organizam o menu lateral; as tarefas e os projetos não são alterados.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={saving} onClick={() => setFolderDialog(null)}>Cancelar</button><button type="submit" className="primary" disabled={saving || !folderTitleDraft.trim()}>{saving ? 'A guardar…' : 'Salvar'}</button></div>
      </form></div>}

      {folderToDelete && <div className="dialog-backdrop"><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-folder-heading" onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setFolderToDelete(null); }}>
        <h2 id="delete-folder-heading">Eliminar pasta?</h2>
        <p>{folderToDelete.title}</p>
        <p className="create-hint">Os projetos e subpastas passam para o nível superior.</p>
        <div className="dialog-actions"><button type="button" className="secondary" autoFocus disabled={saving} onClick={() => setFolderToDelete(null)}>Cancelar</button><button type="button" className="destructive" disabled={saving} onClick={() => void deleteFolder(folderToDelete)}>Eliminar</button></div>
      </div></div>}

      {projectFolderTarget && <div className="dialog-backdrop"><form className="confirm-dialog folder-move-dialog" role="dialog" aria-modal="true" aria-labelledby="move-folder-heading" onSubmit={saveProjectFolder} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setProjectFolderTarget(null); }}>
        <h2 id="move-folder-heading">Mover para pasta</h2>
        <p>{projectFolderTarget.title}</p>
        <label className="create-field-label" htmlFor="project-folder-choice">Pasta</label>
        <select id="project-folder-choice" value={projectFolderChoice} disabled={saving} onChange={(event) => setProjectFolderChoice(event.target.value)}>
          <option value="">Sem pasta (raiz)</option>
          {folders.map((folder) => <option key={folder.id} value={folder.id}>{folderPath(folder)}</option>)}
        </select>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" disabled={saving} onClick={() => setProjectFolderTarget(null)}>Cancelar</button><button type="submit" className="primary" disabled={saving}>{saving ? 'A guardar…' : 'Salvar'}</button></div>
      </form></div>}

      {taskToDelete && (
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
      )}

      {taskToEditNotes && (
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
      )}

      {taskToTag && (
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
      )}

      {projectToRename && (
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
      )}

      {tagsManagerOpen && (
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
      )}

      {backupsOpen && (
        <div className="dialog-backdrop">
          <div
            className="confirm-dialog backups-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="backups-heading"
            onKeyDown={(event) => { if (event.key === 'Escape' && !saving) { setBackupsOpen(false); setRestoreTarget(null); } }}
          >
            <h2 id="backups-heading">Backups</h2>
            <div className="backup-format" role="radiogroup" aria-label="Formato do ficheiro">
              <label>
                <input type="radio" name="backup-format" checked={backupFormat === 'forth'} onChange={() => { setBackupFormat('forth'); setRestoreTarget(null); }} />
                Forth
              </label>
              <label>
                <input type="radio" name="backup-format" checked={backupFormat === 'origin'} onChange={() => { setBackupFormat('origin'); setRestoreTarget(null); }} />
                Super Productivity
              </label>
            </div>
            <p className="backups-hint">
              {backupFormat === 'origin'
                ? 'Importa um backup exportado pelo Super Productivity (coloca o ficheiro nesta pasta). Importa projetos, tarefas, subtarefas, etiquetas e tempo; restantes modelos são ignorados.'
                : 'Os backups ficam na pasta de dados da aplicação. Restaurar substitui todos os projetos, tarefas, etiquetas e tempos atuais.'}
            </p>
            {error && <p role="alert" className="error">{error}</p>}
            {backupLoading ? (
              <p className="search-message" role="status">A carregar backups…</p>
            ) : backups.length === 0 ? (
              <p className="empty">Ainda não há backups. Usa <strong>Exportar backup</strong> no trilho lateral.</p>
            ) : (
              <ul className="backup-list">
                {backups.map((file) => (
                  <li key={file.name}>
                    <span className="backup-name">{file.name}</span>
                    <span className="backup-meta">
                      {new Date(file.createdAt).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })}
                      {' · '}
                      {(file.size / 1024).toFixed(1)} kB
                    </span>
                    <button type="button" className="secondary" disabled={saving} onClick={() => setRestoreTarget(file)}>
                      {backupFormat === 'origin' ? 'Importar' : 'Restaurar'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {restoreTarget && (
              <div className="backup-confirm">
                <p>
                  {backupFormat === 'origin' ? 'Importar' : 'Substituir todos os dados por'}{' '}
                  <strong>{restoreTarget.name}</strong>?
                </p>
                <div className="dialog-actions">
                  <button type="button" className="secondary" disabled={saving} onClick={() => setRestoreTarget(null)}>Cancelar</button>
                  <button type="button" className="destructive" disabled={saving} onClick={() => void restoreBackup(restoreTarget)}>
                    {saving ? 'A importar…' : backupFormat === 'origin' ? 'Importar' : 'Restaurar'}
                  </button>
                </div>
              </div>
            )}
            <div className="dialog-actions">
              <button type="button" className="primary" onClick={() => { setBackupsOpen(false); setRestoreTarget(null); }}>Fechar</button>
            </div>
          </div>
        </div>
      )}

      {undoTask && (
        <div className="undo-bar" role="status">
          Tarefa eliminada.
          <button type="button" onClick={() => void restoreDeleted()} disabled={saving}>
            Desfazer
          </button>
        </div>
      )}
      </div>
    </main>
    </div>
  );
}
