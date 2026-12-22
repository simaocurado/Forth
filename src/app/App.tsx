import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isTauri, invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import TaskListView from '../features/tasks/TaskListView';
import TaskDetailPanel from '../features/tasks/TaskDetailPanel';
import SearchView from '../features/search/SearchView';
import PomodoroView from '../features/pomodoro/PomodoroView';
import SettingsView from '../features/settings/SettingsView';
import PlannerView from '../features/planner/PlannerView';
import ScheduleView from '../features/schedule/ScheduleView';
import TodayScheduleSidebar from '../features/schedule/TodayScheduleSidebar';
import DayStartDialog from '../features/settings/DayStartDialog';
import IdeasView from '../features/ideas/IdeasView';
import ProjectPanel, { type ProjectPageMode } from '../features/projects/ProjectPanel';
import ArchivedProjectsPage from '../features/projects/ArchivedProjectsPage';
import FinishDayPage from '../features/day/FinishDayPage';
import RepeatDialog from '../features/tasks/RepeatDialog';
import { SavedViewEditor, SavedViewPage } from '../features/savedViews/SavedViews';
import { templateTagName } from '../features/savedViews/savedViewTemplates';
import Icon from '../components/Icon';
import type { SavedView } from '../types/savedView';
import type { Task } from '../types/task';
import type { Tag } from '../types/tag';
import type { Timer } from '../types/timer';
import type { TaskSearchResult } from '../types/search';
import { INBOX_PROJECT_ID, type Project, type ProjectFolder } from '../types/project';
import { formatClock, localDayBounds, logicalDayKey } from '../lib/date';
import { useTaskTimer } from '../features/time/useTaskTimer';
import { useAppMenus } from './useAppMenus';
import { usePreferences } from '../features/settings/usePreferences';
import { useSearch } from '../features/search/useSearch';
import { useBackupManager } from '../features/backup/useBackupManager';
import { useSavedViews } from '../features/savedViews/useSavedViews';
import { useTagActions } from '../features/tags/useTagActions';
import { useProjects } from '../features/projects/useProjects';
import ProjectTree from '../features/projects/ProjectTree';
import { useTaskActions } from '../features/tasks/useTaskActions';
import { prepareCompletionSound } from '../features/tasks/completionSound';
import { preparePomodoroSound } from '../features/pomodoro/pomodoroSound';
import BackupDialog from '../features/backup/BackupDialog';
import { CreateProjectDialog, DeleteProjectDialog, RenameProjectDialog, FolderDialog, DeleteFolderDialog, MoveProjectFolderDialog } from '../features/projects/ProjectDialogs';
import { CreateTagDialog, RenameTagDialog, DeleteTagDialog, TagPickerDialog, TagsManagerDialog } from '../features/tags/TagDialogs';
import { DeleteTaskDialog, TaskNotesDialog } from '../features/tasks/TaskDialogs';
import { DeleteViewDialog } from '../features/savedViews/ViewDialogs';

const TODAY_CONTEXT_ID = 'TODAY';

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeTagId, setActiveTagId] = useState<string | null>(null);
  const [isSearchView, setIsSearchView] = useState(false);
  const [isPomodoroView, setIsPomodoroView] = useState(false);
  const [isSettingsView, setIsSettingsView] = useState(false);
  const [schedulePanelOpen, setSchedulePanelOpen] = useState(false);
  const [dayStartDialogOpen, setDayStartDialogOpen] = useState(false);
  const [planningView, setPlanningView] = useState<'none' | 'planner' | 'schedule' | 'ideas'>('none');
  const [dataVersion, setDataVersion] = useState(0);
  const [dayStart, setDayStart] = useState('00:00');
  const [nowMs, setNowMs] = useState(Date.now);
  const todayDay = logicalDayKey(new Date(nowMs), dayStart);
  const [projectPanel, setProjectPanel] = useState<ProjectPageMode | null>(null);
  const [archivedPageOpen, setArchivedPageOpen] = useState(false);
  const [finishDayOpen, setFinishDayOpen] = useState(false);
  const [repeatTask, setRepeatTask] = useState<Task | null>(null);
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [showCompleted, setShowCompleted] = useState(true);
  const [tags, setTags] = useState<Tag[]>([]);
  const [taskToTag, setTaskToTag] = useState<Task | null>(null);
  const [pendingFocusTaskId, setPendingFocusTaskId] = useState<string | null>(null);
  const taskInput = useRef<HTMLInputElement | null>(null);
  const headerActions = useRef<HTMLDetailsElement | null>(null);
  const headerTimerPicker = useRef<HTMLDivElement | null>(null);
  const desktop = isTauri();
  const macDesktop = desktop && /Macintosh|Mac OS X/.test(navigator.userAgent);

  const {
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
  } = useAppMenus(setError);

  const {
    savedViews,
    setSavedViews,
    activeViewId,
    setActiveViewId,
    viewDialogOpen,
    setViewDialogOpen,
    editingView,
    setEditingView,
    viewToDelete,
    setViewToDelete,
    draggingViewId,
    setDraggingViewId,
    draggingViewRef,
    viewDrop,
    setViewDrop,
    selectSavedView,
    saveSavedView,
    duplicateSavedView,
    toggleSavedViewLayout,
    deleteSavedView,
    moveSavedViewTo,
  } = useSavedViews({
    saving,
    setSaving,
    setError,
    clearActiveTag,
    setIsSearchView,
    setIsPomodoroView,
    setIsSettingsView,
    setPlanningView,
    closeProjectPages,
  });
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
    parents.sort((left, right) => Number(left.isDone) - Number(right.isDone) || Number(left.isBacklog) - Number(right.isBacklog));
    return { parentTasks: parents, childrenByParent: children };
  }, [tasks]);
  const activeProject = projects.find((project) => project.id === activeProjectId);
  const activeTag = tags.find((tag) => tag.id === activeTagId) ?? null;
  const activeSavedView = savedViews.find((view) => view.id === activeViewId) ?? null;
  const backlogParents = parentTasks.filter((task) => task.isBacklog);
  const isTodayView = activeProjectId === TODAY_CONTEXT_ID && activeTag === null;
  const isTagView = activeTag !== null;
  const movableTodayCount = parentTasks.filter((task) => !task.isDone).length;
  const viewEditorPageActive = desktop && viewDialogOpen && editingView !== null;
  const isTaskView = !isSearchView && !isPomodoroView && !isSettingsView && !activeSavedView && planningView === 'none' && !archivedPageOpen && !viewEditorPageActive;
  const projectPageActive = desktop && isTaskView && projectPanel !== null && activeProject !== undefined && activeProject.id !== INBOX_PROJECT_ID;
  const archivedPageActive = desktop && archivedPageOpen;
  const finishDayPageActive = desktop && isTaskView && finishDayOpen;
  const detailTask = isTaskView && detailTaskId ? tasks.find((task) => task.id === detailTaskId) ?? null : null;
  const timerCandidates = isTaskView ? tasks.filter((task) => !task.isDone) : [];
  const completedCount = parentTasks.filter((task) => task.isDone).length;
  const firstBacklogIndex = parentTasks.findIndex((task) => !task.isDone && task.isBacklog);

  function openAddTask() {
    setAddTaskOpen(true);
    requestAnimationFrame(() => taskInput.current?.focus());
  }

  useEffect(() => {
    setAddTaskOpen(false);
    setTitle('');
    headerActions.current?.removeAttribute('open');
    setHeaderTimerPickerOpen(false);
  }, [activeProjectId, activeTagId, activeViewId, isSearchView, isPomodoroView, isSettingsView, planningView]);

  useEffect(() => {
    if (isSearchView || isPomodoroView || isSettingsView || planningView !== 'none') setActiveViewId(null);
  }, [isSearchView, isPomodoroView, isSettingsView, planningView]);

  useEffect(() => {
    const closeMenu = (event: PointerEvent) => {
      if (!headerActions.current?.contains(event.target as Node)) headerActions.current?.removeAttribute('open');
      if (!headerTimerPicker.current?.contains(event.target as Node)) setHeaderTimerPickerOpen(false);
    };
    document.addEventListener('pointerdown', closeMenu);
    return () => document.removeEventListener('pointerdown', closeMenu);
  }, []);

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

  const { theme, setTheme, accent, setAccent, completionSoundEnabled, setCompletionSoundEnabled, sidebarVisibility, setSidebarSection, resetSidebarVisibility, taskSort, setTaskSort } = usePreferences(desktop, setError);
  const { searchQuery, setSearchQuery, includeCompleted, setIncludeCompleted, searchResponse, searchLoading } = useSearch(desktop, isSearchView, setError);
  const {
    timer,
    setTimer,
    headerTimerPickerOpen,
    setHeaderTimerPickerOpen,
    clockMs,
    dayTime,
    timerTask,
    startTimer,
    stopTimer,
    headerPlayClick,
  } = useTaskTimer({
    desktop,
    saving,
    setSaving,
    setError,
    todayDay,
    dayStart,
    activeProjectId,
    tasks,
    detailTask,
    timerCandidates,
    refreshTasks,
  });


  const {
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
  } = useProjects({
    saving,
    setSaving,
    setError,
    setTimer,
    setDetailTaskId,
    setProjectPanel,
    setDataVersion,
    setLineMenu,
    refreshTasks,
    projects,
    setProjects,
    activeProjectId,
    setActiveProjectId,
  });

  const {
    tagsManagerOpen,
    setTagsManagerOpen,
    tagDrafts,
    setTagDrafts,
    tagToDelete,
    setTagToDelete,
    tagDialogOpen,
    setTagDialogOpen,
    tagTitle,
    setTagTitle,
    setMissingTagTarget,
    tagRenameTarget,
    setTagRenameTarget,
    tagRenameTitle,
    setTagRenameTitle,
    newTagTitle,
    setNewTagTitle,
    addTag,
    renameTagFromMenu,
    openTagsManager,
    renameTag,
    confirmDeleteTag,
  } = useTagActions({
    saving,
    setSaving,
    setError,
    tags,
    setTags,
    savedViews,
    setSavedViews,
    activeProjectId,
    refreshTasks,
    activeTagId,
    setActiveTagId,
    setDataVersion,
    setNotice,
    selectTag,
  });

  const {
    backupsOpen,
    setBackupsOpen,
    backups,
    backupLoading,
    restoreTarget,
    setRestoreTarget,
    backupStatus,
    exportBackup,
    openBackups,
    restoreBackup,
  } = useBackupManager({ saving, setSaving, setError, afterRestore: reloadAfterRestore });

  const {
    taskToDelete,
    setTaskToDelete,
    taskToEditNotes,
    setTaskToEditNotes,
    notesDraft,
    setNotesDraft,
    undoTask,
    setUndoTask,
    subtaskParentId,
    setSubtaskParentId,
    subtaskTitle,
    setSubtaskTitle,
    subtaskInput,
    runChange,
    addTask,
    createSubtask,
    openSubtaskDraft,
    cancelSubtaskDraft,
    addSubtask,
    updateTitle,
    setDone,
    archiveCompleted,
    setDueDay,
    setDueWithTime,
    setTimeEstimate,
    scheduleForToday,
    moveTask,
    setTaskBacklog,
    duplicateTask,
    moveTaskToProject,
    promoteSubtask,
    nestTask,
    confirmDelete,
    restoreDeleted,
    setTaskTags,
    addTagFromDialog,
    saveNotes,
  } = useTaskActions({
    activeProjectId,
    activeTag,
    todayDay,
    dayStart,
    saving,
    setSaving,
    setError,
    setNotice,
    completionSoundEnabled,
    parentTasks,
    detailTaskId,
    setDetailTaskId,
    refreshTasks,
    title,
    setTitle,
    timer,
    stopTimer,
    setTags,
    newTagTitle,
    setNewTagTitle,
    taskToTag,
    setTaskToTag,
  });

  useEffect(() => {
    if (!desktop) return;
    const unlock = () => { prepareCompletionSound(); preparePomodoroSound(); };
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, [desktop]);

  useEffect(() => {
    setError(null);
  }, [activeProjectId, activeTagId, activeViewId, isSearchView, isPomodoroView, isSettingsView, planningView]);

  useEffect(() => {
    if (!sidebarVisibility.planner && planningView === 'planner') setPlanningView('none');
    if (!sidebarVisibility.schedule && planningView === 'schedule') setPlanningView('none');
    if (!sidebarVisibility.notes && planningView === 'ideas') setPlanningView('none');
    if (!sidebarVisibility.views && activeViewId) setActiveViewId(null);
    if (!sidebarVisibility.pomodoro && isPomodoroView) setIsPomodoroView(false);
    if (!sidebarVisibility.projects) {
      setVisibilityMenuOpen(false);
      if (activeProjectId && activeProjectId !== TODAY_CONTEXT_ID) {
        closeProjectPages();
        setActiveViewId(null);
        setIsSearchView(false);
        setIsPomodoroView(false);
        setIsSettingsView(false);
        setPlanningView('none');
        clearActiveTag();
        setActiveProjectId(TODAY_CONTEXT_ID);
        void invoke<string>('set_active_project', { projectId: TODAY_CONTEXT_ID }).catch((cause: unknown) => setError(String(cause)));
      }
    }
  }, [sidebarVisibility, planningView, activeViewId, isPomodoroView, activeProjectId]);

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
      invoke<SavedView[]>('list_saved_views'),
      invoke<string>('get_active_project'),
      invoke<string>('get_day_start'),
      invoke<Tag[]>('list_tags'),
      invoke<Timer | null>('get_timer'),
      invoke<string | null>('get_active_tag'),
    ])
      .then(([loadedProjects, loadedFolders, loadedViews, selectedId, loadedDayStart, loadedTags, loadedTimer, loadedTag]) => {
        if (!active) return;
        setProjects(loadedProjects);
        setFolders(loadedFolders);
        setSavedViews(loadedViews);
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
    if (finishDayOpen) setDetailTaskId(null);
  }, [finishDayOpen]);

  useEffect(() => {
    if (!undoTask) return;
    const timer = window.setTimeout(() => setUndoTask(null), 5000);
    return () => window.clearTimeout(timer);
  }, [undoTask]);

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

  function closeProjectPages() {
    setProjectPanel(null);
    setArchivedPageOpen(false);
    setFinishDayOpen(false);
    setViewDialogOpen(false);
    setEditingView(null);
  }

  function openViewEditor(target: SavedView | null) {
    closeProjectPages();
    setError(null);
    if (target) {
      setIsSearchView(false);
      setIsPomodoroView(false);
      setIsSettingsView(false);
      setPlanningView('none');
    }
    setEditingView(target);
    setViewDialogOpen(true);
  }

  function selectTag(tagId: string) {
    closeProjectPages();
    setActiveViewId(null);
    setIsPomodoroView(false);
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
    closeProjectPages();
    setActiveViewId(null);
    setIsPomodoroView(false);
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
    closeProjectPages();
    setIsPomodoroView(false);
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
    closeProjectPages();
    setIsPomodoroView(false);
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
      if (!saving && desktop) {
        closeProjectPages();
        setIsPomodoroView(false);
        setIsSettingsView(false);
        setPlanningView('none');
        setIsSearchView(true);
        if (isSearchView) document.getElementById('global-search')?.focus();
      }
    };
    window.addEventListener('keydown', openSearch);
    return () => window.removeEventListener('keydown', openSearch);
  }, [saving, desktop, isSearchView]);

  async function saveDayStart(time: string) {
    if (!time || saving) return;
    if (time === dayStart) {
      setDayStartDialogOpen(false);
      return;
    }
    const previous = dayStart;
    setDayStart(time);
    setSaving(true);
    try {
      await invoke<string>('set_day_start', { time });
      setNowMs(Date.now());
      setDayStartDialogOpen(false);
    } catch (cause) {
      setDayStart(previous);
      throw cause;
    } finally {
      setSaving(false);
    }
  }

  async function reloadAfterRestore() {
    const [nextProjects, nextFolders, nextViews, nextActive, nextDayStart, nextTags, nextTimer] = await Promise.all([
      invoke<Project[]>('list_projects'),
      invoke<ProjectFolder[]>('list_project_folders'),
      invoke<SavedView[]>('list_saved_views'),
      invoke<string>('get_active_project'),
      invoke<string>('get_day_start'),
      invoke<Tag[]>('list_tags'),
      invoke<Timer | null>('get_timer'),
    ]);
    setProjects(nextProjects);
    setFolders(nextFolders);
    setSavedViews(nextViews);
    setActiveViewId(null);
    setActiveProjectId(nextActive);
    setDayStart(nextDayStart);
    setTags(nextTags);
    setTimer(nextTimer);
    setActiveTagId(null);
    setIsPomodoroView(false);
    setIsSettingsView(false);
    setPlanningView('none');
    setIsSearchView(false);
    setDataVersion((version) => version + 1);
  }

  return (
    <div className={sidebarExpanded ? 'app-shell' : 'app-shell sidebar-collapsed'}>
      {macDesktop && <div className="window-drag-region" data-tauri-drag-region aria-hidden="true" />}
      <aside className={sidebarExpanded ? 'project-sidebar expanded' : 'project-sidebar'} aria-label="Projetos">
        <button className="sidebar-toggle" type="button" onClick={() => setSidebarExpanded((open) => !open)} aria-label={sidebarExpanded ? 'Recolher navegação' : 'Expandir navegação'} aria-expanded={sidebarExpanded}>
          <img className="app-logo" src="/logoForth.png" alt="" />
          <span className="sidebar-label app-name">Forth</span>
          <Icon name={sidebarExpanded ? 'chevron_left' : 'chevron_right'} className="sidebar-chevron" />
        </button>
        <div className="sidebar-navigation">
        <nav aria-label="Vistas principais" className="primary-nav">
          {desktop && (
            <button type="button" className={isTodayView && isTaskView ? 'project-link active' : 'project-link'} onClick={() => void selectProject(TODAY_CONTEXT_ID)} disabled={saving} aria-current={isTodayView && isTaskView ? 'page' : undefined} aria-label="Hoje" title="Hoje">
              <span className="project-icon"><Icon name="wb_sunny" /></span>
              <span className="sidebar-label">Hoje</span>
            </button>
          )}
          {sidebarVisibility.projects && projects.filter((project) => project.id === INBOX_PROJECT_ID && !project.isHiddenFromMenu).map((project) => (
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
          {desktop && sidebarVisibility.planner && <button type="button" className={planningView === 'planner' ? 'project-link active' : 'project-link'} onClick={() => { closeProjectPages(); setPlanningView('planner'); setIsSearchView(false); setIsPomodoroView(false); setIsSettingsView(false); }} disabled={saving} aria-current={planningView === 'planner' ? 'page' : undefined} title="Planeador"><span className="project-icon"><Icon name="edit_calendar" /></span><span className="sidebar-label">Planeador</span></button>}
          {desktop && sidebarVisibility.schedule && <button type="button" className={planningView === 'schedule' ? 'project-link active' : 'project-link'} onClick={() => { closeProjectPages(); setPlanningView('schedule'); setIsSearchView(false); setIsPomodoroView(false); setIsSettingsView(false); }} disabled={saving} aria-current={planningView === 'schedule' ? 'page' : undefined} title="Horário"><span className="project-icon"><Icon name="schedule" /></span><span className="sidebar-label">Horário</span></button>}
          {desktop && sidebarVisibility.notes && <button type="button" className={planningView === 'ideas' ? 'project-link active' : 'project-link'} onClick={() => { closeProjectPages(); setPlanningView('ideas'); setIsSearchView(false); setIsPomodoroView(false); setIsSettingsView(false); }} disabled={saving} aria-current={planningView === 'ideas' ? 'page' : undefined} title="Notas"><span className="project-icon"><Icon name="notes" /></span><span className="sidebar-label">Notas</span></button>}
        </nav>
        {sidebarVisibility.views && <>
        <div className="sidebar-group-label first sidebar-label">
          <button type="button" className="sidebar-group-toggle" aria-expanded={openGroups.views} aria-controls="sidebar-views" onClick={() => setOpenGroups((value) => ({ ...value, views: !value.views }))}><Icon name={openGroups.views ? 'expand_more' : 'chevron_right'} /><span>Vistas</span></button>
          <span className="sidebar-group-tools"><button type="button" className="sidebar-group-action always" onClick={() => openViewEditor(null)} aria-label="Nova vista" title="Nova vista"><Icon name="add" /></button></span>
        </div>
        {openGroups.views && <nav id="sidebar-views" aria-label="Vistas personalizadas" className="view-nav">{savedViews.map((view) => <div className={`sidebar-row${viewDrop?.viewId === view.id ? ` drop-${viewDrop.position}` : ''}`} key={view.id}
          onDragOver={(event) => {
            const movingId = draggingViewRef.current;
            if (!movingId || movingId === view.id) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            const rect = event.currentTarget.getBoundingClientRect();
            const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
            setViewDrop((current) => current && current.viewId === view.id && current.position === position ? current : { viewId: view.id, position });
          }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setViewDrop((current) => current?.viewId === view.id ? null : current); }}
          onDrop={(event) => {
            event.preventDefault();
            const movingId = draggingViewRef.current;
            if (!movingId || movingId === view.id) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const after = event.clientY >= rect.top + rect.height / 2;
            const index = savedViews.findIndex((item) => item.id === view.id);
            const beforeId = after ? savedViews[index + 1]?.id ?? null : view.id;
            void moveSavedViewTo(movingId, beforeId);
          }}
        >
          <button type="button" draggable={!saving} className={`project-link saved-view-link${activeSavedView?.id === view.id ? ' active' : ''}${draggingViewId === view.id ? ' dragging' : ''}`} onClick={() => selectSavedView(view.id)} onDragStart={(event) => { event.dataTransfer.setData('text/plain', view.id); event.dataTransfer.effectAllowed = 'move'; draggingViewRef.current = view.id; setDraggingViewId(view.id); setLineMenu(null); }} onDragEnd={() => { draggingViewRef.current = null; setDraggingViewId(null); setViewDrop(null); }} aria-current={activeSavedView?.id === view.id ? 'page' : undefined} title={view.title}><span className="project-icon"><Icon name={view.layout === 'board' ? 'view_kanban' : 'view_list'} /></span><span className="sidebar-label">{view.title}</span></button>
          <button type="button" className="line-menu-button" aria-label={`Opções da vista ${view.title}`} aria-haspopup="menu" aria-expanded={lineMenu?.kind === 'view' && lineMenu.view.id === view.id} onClick={(event) => openLineMenu(event, { kind: 'view', view })}><Icon name="more_vert" /></button>
        </div>)}</nav>}
        </>}
        {sidebarVisibility.projects && <>
        <div className={`sidebar-group-label sidebar-label${!sidebarVisibility.views ? ' first' : ''}`}>
          <button type="button" className="sidebar-group-toggle" aria-expanded={openGroups.projects} aria-controls="sidebar-projects" onClick={() => { setVisibilityMenuOpen(false); setOpenGroups((value) => ({ ...value, projects: !value.projects })); }}><Icon name={openGroups.projects ? 'expand_more' : 'chevron_right'} /><span>Projetos</span></button>
          <span className="sidebar-group-tools"><button type="button" ref={visibilityTrigger} className="sidebar-group-action sidebar-visibility-action" onClick={toggleVisibilityMenu} aria-label="Mostrar ou ocultar projetos" title="Mostrar ou ocultar projetos" aria-haspopup="menu" aria-expanded={visibilityMenuOpen}><Icon name="visibility" /></button><button type="button" className="sidebar-group-action" disabled={saving} onClick={() => openCreateFolder(null)} aria-label="Criar pasta" title="Criar pasta"><Icon name="create_new_folder" /></button><button type="button" className="sidebar-group-action always" disabled={saving} onClick={() => { setError(null); setProjectDialogFolderId(null); setProjectDialogOpen(true); }} aria-label="Criar projeto" title="Criar projeto"><Icon name="add" /></button></span>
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
        </>}
        {lineMenu && createPortal(
          <div ref={lineMenuRef} className="line-menu" role="menu" aria-label="Opções" style={{ top: lineMenuPos.top, left: lineMenuPos.left }}>
            {lineMenu.kind === 'view' && <>
              <button type="button" role="menuitem" onClick={() => { openViewEditor(lineMenu.view); setLineMenu(null); }}><Icon name="edit" />Editar</button>
              <button type="button" role="menuitem" onClick={() => { const view = lineMenu.view; setLineMenu(null); void duplicateSavedView(view); }}><Icon name="content_copy" />Duplicar</button>
              <button type="button" role="menuitem" className="line-menu-danger" onClick={() => { setViewToDelete(lineMenu.view); setLineMenu(null); }}><Icon name="delete" />Excluir</button>
            </>}
            {lineMenu.kind === 'project' && (
              <>
                {lineMenu.project.id !== INBOX_PROJECT_ID && (
                  <button type="button" role="menuitem" onClick={() => { const target = lineMenu.project; setLineMenu(null); setError(null); setRenameTitle(target.title); setProjectToRename(target); }}>
                    <Icon name="edit" />Mudar o nome
                  </button>
                )}
                <button type="button" role="menuitem" onClick={() => void copyContextMarkdown({ kind: 'project', project: lineMenu.project })}>
                  <Icon name="content_copy" />Copiar lista de tarefas
                </button>
                {lineMenu.project.id !== INBOX_PROJECT_ID && (
                  <button type="button" role="menuitem" onClick={() => { const target = lineMenu.project; setLineMenu(null); setError(null); setProjectFolderChoice(target.folderId ?? ''); setProjectFolderTarget(target); }}>
                    <Icon name="drive_file_move" />Mover para pasta…
                  </button>
                )}
              </>
            )}
            {lineMenu.kind === 'folder' && (
              <>
                <button type="button" role="menuitem" onClick={() => { const target = lineMenu.folder; setLineMenu(null); openEditFolder(target); }}>
                  <Icon name="edit" />Editar
                </button>
                <button type="button" role="menuitem" onClick={() => { const target = lineMenu.folder; setLineMenu(null); openCreateFolder(target.id); }}>
                  <Icon name="create_new_folder" />Nova subpasta
                </button>
                <button type="button" role="menuitem" onClick={() => { const target = lineMenu.folder; setLineMenu(null); setError(null); setProjectDialogFolderId(target.id); setProjectDialogOpen(true); }}>
                  <Icon name="add" />Novo projeto
                </button>
                <button type="button" role="menuitem" className="line-menu-danger" onClick={() => { const target = lineMenu.folder; setLineMenu(null); setFolderToDelete(target); }}>
                  <Icon name="delete" />Excluir pasta
                </button>
              </>
            )}
            {lineMenu.kind === 'tag' && (
              <>
                <button type="button" role="menuitem" onClick={() => { const target = lineMenu.tag; setLineMenu(null); setError(null); setTagRenameTitle(target.title); setTagRenameTarget(target); }}>
                  <Icon name="edit" />Mudar o nome
                </button>
                <button type="button" role="menuitem" onClick={() => void copyContextMarkdown({ kind: 'tag', tag: lineMenu.tag })}>
                  <Icon name="content_copy" />Copiar lista de tarefas
                </button>
                <button type="button" role="menuitem" className="line-menu-danger" onClick={() => { const target = lineMenu.tag; setLineMenu(null); setTagToDelete(target); }}>
                  <Icon name="delete" />Excluir tag
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
        {sidebarVisibility.projects && <ProjectTree
          open={openGroups.projects}
          foldersByParent={foldersByParent}
          projectsByFolder={projectsByFolder}
          activeProjectId={activeProjectId}
          isTagView={isTagView}
          isTaskView={isTaskView}
          parentTasks={parentTasks}
          saving={saving}
          projectDrop={projectDrop}
          setProjectDrop={setProjectDrop}
          draggingProjectId={draggingProjectId}
          draggingFolderId={draggingFolderId}
          setDraggingFolderId={setDraggingFolderId}
          projectPointerRef={projectPointerRef}
          suppressProjectClickRef={suppressProjectClickRef}
          draggingFolderRef={draggingFolderRef}
          expandedFolders={expandedFolders}
          setExpandedFolders={setExpandedFolders}
          lineMenu={lineMenu}
          openLineMenu={openLineMenu}
          selectProject={selectProject}
          showProjectDrop={showProjectDrop}
          canMoveFolderInto={canMoveFolderInto}
          moveFolderTo={moveFolderTo}
        />}
        </div>
        {desktop && (
          <nav aria-label="Ferramentas" className="sidebar-footer">
            {sidebarVisibility.pomodoro && <button type="button" className={isPomodoroView ? 'project-link active' : 'project-link'} onClick={() => { closeProjectPages(); setIsPomodoroView(true); setIsSearchView(false); setIsSettingsView(false); setPlanningView('none'); }} disabled={saving} aria-current={isPomodoroView ? 'page' : undefined} title="Pomodoro">
              <span className="project-icon"><Icon name="timelapse" /></span><span className="sidebar-label">Pomodoro</span>
            </button>}
            <button type="button" className={isSettingsView ? 'project-link active' : 'project-link'} onClick={() => { closeProjectPages(); setIsSettingsView(true); setIsSearchView(false); setIsPomodoroView(false); setPlanningView('none'); }} disabled={saving} aria-current={isSettingsView ? 'page' : undefined} title="Configurações">
              <span className="project-icon"><Icon name="settings" /></span><span className="sidebar-label">Configurações</span>
            </button>
          </nav>
        )}
        {desktop && tagsMenuOpen && createPortal(
          <div id="settings-tags-menu" ref={tagsMenu} className="tags-popover" role="dialog" aria-label="Etiquetas" style={{ top: tagsMenuPos.top, left: tagsMenuPos.left }}>
            <div className="tags-popover-heading"><strong>Etiquetas</strong><span>{tags.length}</span></div>
            <div className="tags-popover-list">
              {tags.length === 0 && <p className="tags-popover-empty">Ainda não há etiquetas.</p>}
              {tags.map((tag) => <div className="tags-popover-row" key={tag.id}>
                <button type="button" className={tag.id === activeTagId && isTaskView ? 'tags-popover-link active' : 'tags-popover-link'} onClick={() => { selectTag(tag.id); setTagsMenuOpen(false); }} disabled={saving} aria-current={tag.id === activeTagId && isTaskView ? 'page' : undefined} title={tag.title}><Icon name="label" /><span>{tag.title}</span></button>
                <button type="button" className="tags-popover-more" aria-label={`Opções da etiqueta ${tag.title}`} title="Opções da etiqueta" aria-haspopup="menu" onClick={(event) => { openLineMenu(event, { kind: 'tag', tag }); setTagsMenuOpen(false); }}><Icon name="more_vert" /></button>
              </div>)}
            </div>
            <div className="tags-popover-actions"><button type="button" onClick={() => { setTagsMenuOpen(false); setError(null); setTagDialogOpen(true); }}><Icon name="add" />Nova etiqueta</button><button type="button" onClick={() => { setTagsMenuOpen(false); openTagsManager(); }}><Icon name="tune" />Gerir</button></div>
          </div>, document.body,
        )}
      </aside>
    <main className={detailTask ? 'main-with-task-detail' : undefined}>
      <header className="main-header" onMouseDown={(event) => {
        if (!macDesktop || event.button !== 0 || (event.target as HTMLElement).closest('button, input, label, summary, details, a')) return;
        void getCurrentWindow().startDragging();
      }}>
        <span className={isTaskView && !isTagView && activeProject?.id === INBOX_PROJECT_ID ? 'header-context-icon inbox-icon' : isTaskView && !isTagView && activeProject ? 'header-context-icon project-context-icon' : 'header-context-icon'} style={isTaskView && activeProject?.color ? { color: activeProject.color } : undefined}><Icon name={viewEditorPageActive ? 'settings' : archivedPageActive ? 'inventory_2' : finishDayPageActive ? 'nights_stay' : planningView === 'planner' ? 'edit_calendar' : planningView === 'schedule' ? 'schedule' : planningView === 'ideas' ? 'lightbulb' : isSettingsView ? 'settings' : isSearchView ? 'search' : isPomodoroView ? 'timelapse' : activeSavedView ? activeSavedView.layout === 'board' ? 'view_kanban' : 'view_list' : isTagView ? 'label' : isTodayView ? 'wb_sunny' : activeProject?.icon || 'inbox'} /></span>
        <h1>{viewEditorPageActive ? 'Configurações da vista' : archivedPageActive ? 'Projetos arquivados' : finishDayPageActive ? 'Encerrar o dia' : planningView === 'planner' ? 'Planeador' : planningView === 'schedule' ? 'Horário' : planningView === 'ideas' ? 'Notas' : isSettingsView ? 'Configurações globais' : isSearchView ? 'Pesquisa' : isPomodoroView ? 'Pomodoro' : activeSavedView ? activeSavedView.title : isTagView ? activeTag.title : isTodayView ? 'Hoje' : activeProject?.id === INBOX_PROJECT_ID ? 'Caixa de entrada' : activeProject?.title ?? 'A carregar…'}</h1>
        {activeSavedView && <><button type="button" className="saved-view-header-layout" disabled={saving} onClick={() => void toggleSavedViewLayout(activeSavedView)} aria-label={activeSavedView.layout === 'board' ? 'Mostrar como Lista' : 'Mostrar como Quadro'} title={activeSavedView.layout === 'board' ? 'Mostrar como Lista' : 'Mostrar como Quadro'}><Icon name={activeSavedView.layout === 'board' ? 'view_list' : 'view_kanban'} /></button><button type="button" className={viewEditorPageActive && editingView?.id === activeSavedView.id ? 'saved-view-header-settings active' : 'saved-view-header-settings'} disabled={saving} onClick={() => { if (viewEditorPageActive && editingView?.id === activeSavedView.id) closeProjectPages(); else openViewEditor(activeSavedView); }} aria-label="Configurações da vista" aria-pressed={viewEditorPageActive && editingView?.id === activeSavedView.id} title="Configurações da vista"><Icon name="settings" /></button><details className="header-actions saved-view-header-actions" onKeyDown={(event) => { if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); } }}><summary aria-label="Opções da vista" title="Opções da vista">⋮</summary><div className="header-actions-menu"><button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); void duplicateSavedView(activeSavedView); }}>Duplicar vista</button><button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setViewToDelete(activeSavedView); }}>Excluir vista</button></div></details></>}
        {desktop && isTaskView && !isTagView && activeProject && activeProject.id !== INBOX_PROJECT_ID && (
          <button type="button" className={projectPanel === 'settings' ? 'header-project-settings active' : 'header-project-settings'} disabled={saving} onClick={() => { setError(null); setProjectPanel((current) => current === 'settings' ? null : 'settings'); }} aria-label="Configurações do projeto" aria-pressed={projectPanel === 'settings'} title="Configurações do projeto"><Icon name="settings" /></button>
        )}
        {desktop && isTaskView && !isTagView && (
          <details ref={headerActions} className="header-actions" onKeyDown={(event) => { if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); } }}>
            <summary aria-label="Opções da vista" title="Opções da vista">⋮</summary>
            <div className="header-actions-menu">
              {activeProject && activeProject.id !== INBOX_PROJECT_ID && <button type="button" disabled={saving} onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setError(null); setRenameTitle(activeProject.title); setProjectToRename(activeProject); }}>Renomear projeto</button>}
              {activeProject && activeProject.id !== INBOX_PROJECT_ID && <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setProjectPanel('history'); }}>Histórico do projeto</button>}
              {activeProject && activeProject.id !== INBOX_PROJECT_ID && <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setProjectPanel('metrics'); }}>Métricas do projeto</button>}
              {activeProject && activeProject.id !== INBOX_PROJECT_ID && <button type="button" disabled={saving} onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setError(null); setProjectFolderChoice(activeProject.folderId ?? ''); setProjectFolderTarget(activeProject); }}>Mover para pasta…</button>}
              {activeProject && <button type="button" disabled={saving} onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); void toggleProjectBacklog(); }}>{activeProject.isEnableBacklog ? 'Desativar backlog' : 'Ativar backlog'}</button>}
              {activeProject && activeProject.id !== INBOX_PROJECT_ID && <button type="button" className="header-menu-danger" disabled={saving} onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setError(null); setProjectToDelete(activeProject); }}>Eliminar projeto…</button>}
              {isTodayView && <button type="button" className="header-menu-day-start" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setDayStartDialogOpen(true); }}><Icon name="schedule" /><span>Início do dia</span><small>{dayStart}</small></button>}
              {isTodayView && <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setFinishDayOpen(true); }}>Rever o dia…</button>}
            </div>
          </details>
        )}
        <span className="header-spacer" />
        {desktop && <div className="header-quick-actions" aria-label="Ações rápidas">
          <button id="header-today-schedule-button" type="button" className={schedulePanelOpen ? 'header-schedule-button active' : 'header-schedule-button'} onClick={() => setSchedulePanelOpen((open) => !open)} aria-label="Horário de hoje" aria-pressed={schedulePanelOpen} aria-controls={schedulePanelOpen ? 'today-schedule-sidebar' : undefined} title="Horário de hoje"><Icon name="schedule" /></button>
          <button id="header-search-button" type="button" className={isSearchView ? 'header-search-button active' : 'header-search-button'} disabled={saving} onClick={() => { if (isSearchView) { document.getElementById('global-search')?.focus(); return; } closeProjectPages(); setIsPomodoroView(false); setIsSettingsView(false); setPlanningView('none'); setIsSearchView(true); }} aria-label="Pesquisar" aria-current={isSearchView ? 'page' : undefined} title="Pesquisar (Shift+F)"><Icon name="search" /></button>
          {(isTaskView || timer) && <>
          <div className="header-timer-control" ref={headerTimerPicker} onKeyDown={(event) => {
            if (event.key === 'Escape' && headerTimerPickerOpen) { event.stopPropagation(); setHeaderTimerPickerOpen(false); event.currentTarget.querySelector<HTMLButtonElement>('.header-play')?.focus(); }
            if (headerTimerPickerOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
              event.preventDefault();
              const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
              const index = items.indexOf(document.activeElement as HTMLButtonElement);
              const next = index < 0 ? (event.key === 'ArrowDown' ? 0 : items.length - 1) : (index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
              items[next]?.focus();
            }
          }}>
            <button type="button" className="header-play" disabled={loading || saving || (!timer && timerCandidates.length === 0)} onClick={headerPlayClick} aria-label={timer ? `Parar contagem de ${timerTask?.title ?? 'tarefa em curso'}` : detailTask && !detailTask.isDone ? `Iniciar contagem de ${detailTask.title}` : 'Iniciar contagem de uma tarefa'} aria-expanded={!timer && timerCandidates.length > 1 ? headerTimerPickerOpen : undefined} aria-controls={headerTimerPickerOpen ? 'header-timer-picker' : undefined} title={timer ? `Parar contagem de ${timerTask?.title ?? 'tarefa em curso'}` : 'Iniciar contagem'}><Icon name={timer ? 'pause' : 'play_arrow'} /></button>
            {timer && <span className="header-timer-running" title={timerTask?.title ?? 'Tarefa em curso'}><span>{timerTask?.title ?? 'A contar tempo'}</span><strong>{formatClock((timerTask?.timeSpent ?? 0) + Math.max(0, clockMs - timer.startedAt))}</strong></span>}
            {headerTimerPickerOpen && !timer && <div id="header-timer-picker" className="header-timer-picker" role="menu" aria-label="Escolher tarefa para contar tempo"><strong>Contar tempo de…</strong>{timerCandidates.map((task) => <button key={task.id} type="button" role="menuitem" onClick={() => { setHeaderTimerPickerOpen(false); void startTimer(task.id); }}><Icon name="play_arrow" /><span>{task.parentId ? '↳ ' : ''}{task.title}{(isTodayView || isTagView) && <small>{projects.find((project) => project.id === task.projectId)?.title ?? 'Inbox'}</small>}</span></button>)}</div>}
          </div>
          {isTaskView && !finishDayPageActive && <button type="button" className="header-add-task" onClick={openAddTask} disabled={loading || saving} aria-label="Adicionar tarefa" aria-controls={addTaskOpen ? 'task-create-form' : undefined} aria-expanded={addTaskOpen} title="Adicionar tarefa"><Icon name="add" /></button>}
          </>}
        </div>}
      </header>

      <div className={viewEditorPageActive ? 'work-view view-editor-page-work-view' : archivedPageActive || projectPageActive || finishDayPageActive ? 'work-view project-page-work-view' : isSearchView ? 'work-view search-work-view' : isSettingsView ? 'work-view settings-work-view' : planningView === 'planner' ? 'work-view planner-work-view' : planningView === 'schedule' ? 'work-view schedule-work-view' : planningView === 'ideas' ? 'work-view ideas-work-view' : activeSavedView ? 'work-view saved-view-work-view' : 'work-view'}>

      {!desktop && (
        <p className="notice" role="status">
          Abre a aplicação com <code>npm run tauri dev</code> para usar o backend Rust.
        </p>
      )}

      {desktop && isTaskView && addTaskOpen && !projectPageActive && !finishDayPageActive && (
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

      {error && (
        <div role="alert" className="error error-banner">
          <span className="error-banner-content"><Icon name="error" /><span>{error}</span></span>
          <button type="button" className="error-close" onClick={() => setError(null)} aria-label="Fechar mensagem" title="Fechar"><Icon name="close" /></button>
        </div>
      )}

      {desktop && <PomodoroView active={isPomodoroView} onNotice={setNotice} onOpen={() => { closeProjectPages(); setIsPomodoroView(true); setIsSearchView(false); setIsSettingsView(false); setPlanningView('none'); }} />}

      {desktop && isSearchView && (
        <SearchView
          query={searchQuery}
          onQueryChange={setSearchQuery}
          onClose={() => { setIsSearchView(false); document.getElementById('header-search-button')?.focus(); }}
          includeCompleted={includeCompleted}
          onIncludeCompletedChange={setIncludeCompleted}
          response={searchResponse}
          loading={searchLoading}
          onOpenResult={(result) => void openSearchResult(result)}
          onOpenProject={(project) => void selectProject(project.id)}
          onRestoreResult={(result) => void restoreSearchResult(result)}
        />
      )}

      {desktop && isSettingsView && <SettingsView theme={theme} onThemeChange={setTheme} accent={accent} onAccentChange={setAccent} completionSoundEnabled={completionSoundEnabled} onCompletionSoundChange={(enabled) => { setCompletionSoundEnabled(enabled); localStorage.setItem('forth-completion-sound', enabled ? 'on' : 'off'); }} sidebarVisibility={sidebarVisibility} onSidebarVisibilityChange={setSidebarSection} onResetSidebarVisibility={resetSidebarVisibility} onExportBackup={() => void exportBackup()} onOpenBackups={() => void openBackups()} onOpenTagsManager={openTagsManager} onOpenArchivedProjects={() => { closeProjectPages(); setIsSettingsView(false); setArchivedPageOpen(true); }} onToggleTags={toggleTagsMenu} tagsButtonRef={tagsTrigger} tagsMenuOpen={tagsMenuOpen} tagCount={tags.length} backupStatus={backupStatus} />}

      {desktop && planningView === 'planner' && <PlannerView todayDay={todayDay} dayStart={dayStart} refreshKey={dataVersion} onTasksChanged={() => setDataVersion((version) => version + 1)} onOpenTask={(task) => { void selectProject(task.projectId).then(() => setPendingFocusTaskId(task.id)); }} />}
      {desktop && planningView === 'schedule' && <ScheduleView todayDay={todayDay} refreshKey={dataVersion} projects={projects} onTasksChanged={() => setDataVersion((version) => version + 1)} onOpenTask={(task) => { void selectProject(task.projectId).then(() => setPendingFocusTaskId(task.id)); }} />}
      {desktop && planningView === 'ideas' && <IdeasView />}
      {desktop && activeSavedView && planningView === 'none' && !isSearchView && !isPomodoroView && !isSettingsView && !viewDialogOpen && <SavedViewPage view={activeSavedView} projects={projects} tags={tags} refreshKey={dataVersion} todayDay={todayDay} completionSoundEnabled={completionSoundEnabled} sort={taskSort} onSortChange={setTaskSort} onTasksChanged={() => setDataVersion((version) => version + 1)} onCreateTag={(tagId) => { setError(null); setTagTitle(templateTagName(tagId) ?? ''); setMissingTagTarget({ viewId: activeSavedView.id, tagId }); setTagDialogOpen(true); }} onViewChange={(updated) => setSavedViews((current) => current.map((view) => view.id === updated.id ? updated : view))} onOpenTask={(task) => { void selectProject(task.projectId).then(() => setPendingFocusTaskId(task.id)); }} />}
      {archivedPageActive && <ArchivedProjectsPage onClose={() => { setArchivedPageOpen(false); setIsSettingsView(true); }} onRestored={async () => { setProjects(await invoke<Project[]>('list_projects')); setDataVersion((version) => version + 1); }} />}
      {projectPageActive && projectPanel && <ProjectPanel project={activeProject ?? null} initialMode={projectPanel} onClose={() => setProjectPanel(null)} onChanged={async (archivedId) => { setProjects(await invoke<Project[]>('list_projects')); if (archivedId && activeProjectId === archivedId) await selectProject(INBOX_PROJECT_ID); setDataVersion((version) => version + 1); }} />}
      {finishDayPageActive && <FinishDayPage day={todayDay} dayStart={dayStart} onClose={() => setFinishDayOpen(false)} onSaved={async () => { if (activeProjectId) await refreshTasks(activeProjectId); setDataVersion((version) => version + 1); }} />}
      {desktop && repeatTask && <RepeatDialog key={repeatTask.id} task={repeatTask} todayDay={todayDay} onClose={() => setRepeatTask(null)} onChanged={async () => { if (activeProjectId) await refreshTasks(activeProjectId); setDataVersion((version) => version + 1); }} />}

      {!projectPageActive && !archivedPageActive && !viewEditorPageActive && !finishDayPageActive && (
      <TaskListView
        desktop={desktop}
        isTaskView={isTaskView}
        isTagView={isTagView}
        activeProject={activeProject}
        activeTag={activeTag}
        loading={loading}
        tasks={tasks}
        isTodayView={isTodayView}
        openAddTask={openAddTask}
        parentTasks={parentTasks}
        childrenByParent={childrenByParent}
        firstBacklogIndex={firstBacklogIndex}
        sort={taskSort}
        onSortChange={setTaskSort}
        movableTodayCount={movableTodayCount}
        showCompleted={showCompleted}
        setShowCompleted={setShowCompleted}
        completedCount={completedCount}
        backlogParents={backlogParents}
        saving={saving}
        projects={projects}
        todayDay={todayDay}
        setDueDay={setDueDay}
        scheduleForToday={scheduleForToday}
        setDueWithTime={setDueWithTime}
        setTaskBacklog={setTaskBacklog}
        updateTitle={updateTitle}
        setDone={setDone}
        setDetailTaskId={setDetailTaskId}
        completionSoundEnabled={completionSoundEnabled}
        moveTask={moveTask}
        duplicateTask={duplicateTask}
        setError={setError}
        setNotesDraft={setNotesDraft}
        setTaskToEditNotes={setTaskToEditNotes}
        setNewTagTitle={setNewTagTitle}
        setTaskToTag={setTaskToTag}
        setTaskToDelete={setTaskToDelete}
        moveTaskToProject={moveTaskToProject}
        promoteSubtask={promoteSubtask}
        nestTask={nestTask}
        setRepeatTask={setRepeatTask}
        timer={timer}
        clockMs={clockMs}
        dayTime={dayTime}
        startTimer={startTimer}
        stopTimer={stopTimer}
        openSubtaskDraft={openSubtaskDraft}
        subtaskParentId={subtaskParentId}
        addSubtask={addSubtask}
        subtaskInput={subtaskInput}
        subtaskTitle={subtaskTitle}
        setSubtaskTitle={setSubtaskTitle}
        cancelSubtaskDraft={cancelSubtaskDraft}
        setFinishDayOpen={setFinishDayOpen}
        archiveCompleted={archiveCompleted}
      />
      )}



      {viewDialogOpen && <SavedViewEditor key={editingView?.id ?? 'new'} view={editingView} tags={tags} projects={projects} saving={saving} error={error} onClose={() => { setViewDialogOpen(false); setEditingView(null); }} onDelete={() => { if (editingView) { setViewToDelete(editingView); setViewDialogOpen(false); setEditingView(null); } }} onSave={(title, layout, cols, sections) => void saveSavedView(title, layout, cols, sections)} />}







      {notice && <div className="app-toast" role="status"><Icon name="check_circle" /><span>{notice}</span></div>}






      {dayStartDialogOpen && <DayStartDialog initialValue={dayStart} onClose={() => setDayStartDialogOpen(false)} onSave={saveDayStart} />}

      {projectDialogOpen && <CreateProjectDialog saving={saving} error={error} projectTitle={projectTitle} setProjectTitle={setProjectTitle} projectBacklog={projectBacklog} setProjectBacklog={setProjectBacklog} setProjectDialogOpen={setProjectDialogOpen} addProject={addProject} />}
      {tagDialogOpen && <CreateTagDialog saving={saving} error={error} tagTitle={tagTitle} setTagTitle={setTagTitle} setTagDialogOpen={setTagDialogOpen} setMissingTagTarget={setMissingTagTarget} addTag={addTag} />}
      {viewToDelete && <DeleteViewDialog saving={saving} viewToDelete={viewToDelete} setViewToDelete={setViewToDelete} deleteSavedView={deleteSavedView} />}
      {projectToDelete && <DeleteProjectDialog saving={saving} error={error} projectToDelete={projectToDelete} setProjectToDelete={setProjectToDelete} deleteProject={deleteProject} />}
      {folderDialog && <FolderDialog saving={saving} error={error} folderDialog={folderDialog} folderTitleDraft={folderTitleDraft} folderColorDraft={folderColorDraft} setFolderTitleDraft={setFolderTitleDraft} setFolderColorDraft={setFolderColorDraft} setFolderDialog={setFolderDialog} saveFolder={saveFolder} />}
      {folderToDelete && <DeleteFolderDialog saving={saving} folderToDelete={folderToDelete} setFolderToDelete={setFolderToDelete} deleteFolder={deleteFolder} />}
      {projectFolderTarget && <MoveProjectFolderDialog saving={saving} error={error} projectFolderTarget={projectFolderTarget} projectFolderChoice={projectFolderChoice} setProjectFolderChoice={setProjectFolderChoice} folders={folders} folderPath={folderPath} setProjectFolderTarget={setProjectFolderTarget} saveProjectFolder={saveProjectFolder} />}
      {tagRenameTarget && <RenameTagDialog saving={saving} error={error} tagRenameTitle={tagRenameTitle} setTagRenameTitle={setTagRenameTitle} setTagRenameTarget={setTagRenameTarget} renameTagFromMenu={renameTagFromMenu} />}
      {tagToDelete && !tagsManagerOpen && <DeleteTagDialog saving={saving} tagToDelete={tagToDelete} setTagToDelete={setTagToDelete} confirmDeleteTag={confirmDeleteTag} />}
      {taskToDelete && <DeleteTaskDialog taskToDelete={taskToDelete} setTaskToDelete={setTaskToDelete} confirmDelete={confirmDelete} />}
      {taskToEditNotes && <TaskNotesDialog saving={saving} error={error} taskToEditNotes={taskToEditNotes} notesDraft={notesDraft} setNotesDraft={setNotesDraft} setTaskToEditNotes={setTaskToEditNotes} saveNotes={saveNotes} />}
      {taskToTag && <TagPickerDialog saving={saving} error={error} taskToTag={taskToTag} tags={tags} setTaskToTag={setTaskToTag} newTagTitle={newTagTitle} setNewTagTitle={setNewTagTitle} setTaskTags={setTaskTags} addTagFromDialog={addTagFromDialog} />}
      {projectToRename && <RenameProjectDialog saving={saving} error={error} renameTitle={renameTitle} setRenameTitle={setRenameTitle} setProjectToRename={setProjectToRename} renameProject={renameProject} />}
      {tagsManagerOpen && <TagsManagerDialog saving={saving} error={error} tags={tags} tagDrafts={tagDrafts} setTagDrafts={setTagDrafts} tagToDelete={tagToDelete} setTagToDelete={setTagToDelete} setTagsManagerOpen={setTagsManagerOpen} renameTag={renameTag} confirmDeleteTag={confirmDeleteTag} />}

      <BackupDialog
        open={backupsOpen}
        saving={saving}
        error={error}
        backups={backups}
        backupLoading={backupLoading}
        restoreTarget={restoreTarget}
        onClose={() => { setBackupsOpen(false); setRestoreTarget(null); }}
        onRestoreTargetChange={setRestoreTarget}
        onRestore={(file) => void restoreBackup(file)}
      />

      {undoTask && (
        <div className="undo-bar" role="status">
          <Icon name="delete" />
          <span>Tarefa eliminada.</span>
          <button type="button" onClick={() => void restoreDeleted()} disabled={saving}>
            Desfazer
          </button>
        </div>
      )}
      </div>
    </main>
    {detailTask && <TaskDetailPanel key={detailTask.id} task={detailTask} subtasks={childrenByParent.get(detailTask.id) ?? []} todayDay={todayDay} busy={saving} onClose={() => setDetailTaskId(null)} onCreateSubtask={(parentId, nextTitle) => runChange(() => createSubtask(parentId, nextTitle))} onSetDone={setDone} onSetDueDay={setDueDay} onSetDueWithTime={setDueWithTime} onSetTimeEstimate={setTimeEstimate} onSaveNotes={(id, notes) => runChange(() => invoke<Task>('set_task_notes', { id, notes }))} onRequestTags={(selectedTask) => { setError(null); setNewTagTitle(''); setTaskToTag(selectedTask); }} onRequestRepeat={setRepeatTask} />}
    {desktop && schedulePanelOpen && <TodayScheduleSidebar refreshKey={dataVersion} onClose={() => setSchedulePanelOpen(false)} onTasksChanged={() => setDataVersion((version) => version + 1)} onOpenTask={(task) => { void selectProject(task.projectId).then(() => setPendingFocusTaskId(task.id)); }} />}
    </div>
  );
}
