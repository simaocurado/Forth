import { useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { localDayBounds } from '../../lib/date';
import { INBOX_PROJECT_ID } from '../../types/project';
import type { Tag } from '../../types/tag';
import type { Task } from '../../types/task';
import type { Timer } from '../../types/timer';
import { prepareCompletionSound, playCompletionSound } from './completionSound';

const TODAY_CONTEXT_ID = 'TODAY';

type Params = {
  activeProjectId: string | null;
  activeTag: Tag | null;
  todayDay: string;
  dayStart: string;
  saving: boolean;
  setSaving: (value: boolean) => void;
  setError: (error: string | null) => void;
  setNotice: (notice: string | null) => void;
  completionSoundEnabled: boolean;
  parentTasks: Task[];
  detailTaskId: string | null;
  setDetailTaskId: Dispatch<SetStateAction<string | null>>;
  refreshTasks: (projectId: string) => Promise<void>;
  title: string;
  setTitle: (title: string) => void;
  timer: Timer | null;
  stopTimer: () => Promise<void>;
  setTags: Dispatch<SetStateAction<Tag[]>>;
  newTagTitle: string;
  setNewTagTitle: Dispatch<SetStateAction<string>>;
  taskToTag: Task | null;
  setTaskToTag: Dispatch<SetStateAction<Task | null>>;
};

export function useTaskActions({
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
}: Params) {
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [taskToEditNotes, setTaskToEditNotes] = useState<Task | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [undoTask, setUndoTask] = useState<Task | null>(null);
  const [subtaskParentId, setSubtaskParentId] = useState<string | null>(null);
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const subtaskOrigin = useRef<HTMLLIElement | null>(null);
  const subtaskInput = useRef<HTMLInputElement | null>(null);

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


  async function updateTitle(id: string, newTitle: string) {
    return runChange(() => invoke<Task>('update_task_title', { id, title: newTitle }));
  }

  async function setDone(id: string, isDone: boolean): Promise<boolean> {
    if (isDone && completionSoundEnabled) prepareCompletionSound();
    const saved = await runChange(() => invoke<Task>('set_task_done', { id, isDone, completionDay: todayDay }));
    if (saved && isDone && completionSoundEnabled) playCompletionSound();
    return saved;
  }

  async function archiveCompleted(): Promise<void> {
    const ids = parentTasks.filter((task) => task.isDone).map((task) => task.id);
    if (!ids.length) return;
    if (await runChange(() => invoke<number>('archive_completed_tasks', { ids, day: todayDay }))) {
      if (detailTaskId && ids.includes(detailTaskId)) setDetailTaskId(null);
      setNotice(`${ids.length} ${ids.length === 1 ? 'tarefa concluída arquivada' : 'tarefas concluídas arquivadas'}.`);
    }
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
    await setDueDay(id, todayDay);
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


  async function moveTask(id: string, direction: 'up' | 'down' | 'top' | 'bottom') {
    await runChange(() => activeProjectId === TODAY_CONTEXT_ID
      ? invoke<boolean>('move_today_task', { id, direction, day: todayDay, ...localDayBounds(todayDay, dayStart) })
      : invoke<boolean>('move_task', { id, direction }));
  }

  async function setTaskBacklog(id: string, isBacklog: boolean) {
    await runChange(() => invoke<Task>('set_task_backlog', { id, isBacklog }));
  }

  return {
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
  };
}
