import { type Dispatch, type FormEvent, type RefObject, type SetStateAction } from 'react';
import type { Project } from '../../types/project';
import type { Tag } from '../../types/tag';
import type { Task } from '../../types/task';
import type { Timer } from '../../types/timer';
import Icon from '../../components/Icon';
import TaskRow from './TaskRow';
import EmptyTaskState from './EmptyTaskState';
import TaskSortControl from './TaskSortControl';
import { sortTasks, type TaskSort } from './taskSort';

type Props = {
  desktop: boolean;
  isTaskView: boolean;
  isTagView: boolean;
  activeProject: Project | undefined;
  activeTag: Tag | null;
  loading: boolean;
  tasks: Task[];
  isTodayView: boolean;
  openAddTask: () => void;
  parentTasks: Task[];
  childrenByParent: Map<string, Task[]>;
  firstBacklogIndex: number;
  sort: TaskSort;
  onSortChange: (sort: TaskSort) => void;
  movableTodayCount: number;
  showCompleted: boolean;
  setShowCompleted: Dispatch<SetStateAction<boolean>>;
  completedCount: number;
  backlogParents: Task[];
  saving: boolean;
  projects: Project[];
  todayDay: string;
  setDueDay: (id: string, dueDay: string | null) => Promise<void>;
  scheduleForToday: (id: string) => Promise<void>;
  setDueWithTime: (id: string, dueWithTime: number | null) => Promise<void>;
  setTaskBacklog: (id: string, isBacklog: boolean) => Promise<void>;
  updateTitle: (id: string, title: string) => Promise<boolean>;
  setDone: (id: string, isDone: boolean) => Promise<boolean>;
  setDetailTaskId: Dispatch<SetStateAction<string | null>>;
  completionSoundEnabled: boolean;
  moveTask: (id: string, direction: 'up' | 'down' | 'top' | 'bottom') => Promise<void>;
  duplicateTask: (id: string) => Promise<void>;
  setError: Dispatch<SetStateAction<string | null>>;
  setNotesDraft: Dispatch<SetStateAction<string>>;
  setTaskToEditNotes: Dispatch<SetStateAction<Task | null>>;
  setNewTagTitle: Dispatch<SetStateAction<string>>;
  setTaskToTag: Dispatch<SetStateAction<Task | null>>;
  setTaskToDelete: Dispatch<SetStateAction<Task | null>>;
  moveTaskToProject: (id: string, targetProjectId: string) => Promise<void>;
  promoteSubtask: (id: string) => Promise<void>;
  nestTask: (id: string, parentId: string) => Promise<void>;
  setRepeatTask: Dispatch<SetStateAction<Task | null>>;
  timer: Timer | null;
  clockMs: number;
  dayTime: Record<string, number>;
  startTimer: (id: string) => Promise<void>;
  stopTimer: () => Promise<void>;
  openSubtaskDraft: (task: Task, origin: HTMLLIElement) => void;
  subtaskParentId: string | null;
  addSubtask: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  subtaskInput: RefObject<HTMLInputElement | null>;
  subtaskTitle: string;
  setSubtaskTitle: Dispatch<SetStateAction<string>>;
  cancelSubtaskDraft: (restoreFocus?: boolean) => void;
  setFinishDayOpen: Dispatch<SetStateAction<boolean>>;
  archiveCompleted: () => Promise<void>;
};

export default function TaskListView({
  desktop,
  isTaskView,
  isTagView,
  activeProject,
  activeTag,
  loading,
  tasks,
  isTodayView,
  openAddTask,
  parentTasks,
  childrenByParent,
  firstBacklogIndex,
  sort,
  onSortChange,
  movableTodayCount,
  showCompleted,
  setShowCompleted,
  completedCount,
  backlogParents,
  saving,
  projects,
  todayDay,
  setDueDay,
  scheduleForToday,
  setDueWithTime,
  setTaskBacklog,
  updateTitle,
  setDone,
  setDetailTaskId,
  completionSoundEnabled,
  moveTask,
  duplicateTask,
  setError,
  setNotesDraft,
  setTaskToEditNotes,
  setNewTagTitle,
  setTaskToTag,
  setTaskToDelete,
  moveTaskToProject,
  promoteSubtask,
  nestTask,
  setRepeatTask,
  timer,
  clockMs,
  dayTime,
  startTimer,
  stopTimer,
  openSubtaskDraft,
  subtaskParentId,
  addSubtask,
  subtaskInput,
  subtaskTitle,
  setSubtaskTitle,
  cancelSubtaskDraft,
  setFinishDayOpen,
  archiveCompleted,
}: Props) {
  const openTaskCount = tasks.filter((task) => !task.isDone).length;
  const allCompleted = tasks.length > 0 && openTaskCount === 0;
  const showEmptyState = !loading && openTaskCount === 0;
  const emptyTitle = allCompleted
    ? 'Todas as tarefas concluídas'
    : isTagView
      ? `Ainda não há tarefas com #${activeTag?.title ?? ''}`
      : isTodayView
        ? 'Nenhuma tarefa planeada'
        : 'Ainda não há tarefas';
  const emptyDescription = allCompleted
    ? 'Bom trabalho. Adiciona uma nova tarefa quando estiveres pronto.'
    : isTodayView
      ? 'Hoje mostra o que planeia fazer hoje. Adicione aqui uma tarefa ou planeie uma a partir da sua Caixa de entrada.'
      : isTagView
        ? 'Adiciona uma tarefa com esta etiqueta para a veres aqui.'
        : 'Adiciona a primeira tarefa com o botão abaixo.';

  const manualOrder = sort.field === 'manual';
  const sortedParentTasks = manualOrder ? parentTasks : (() => {
    const groups = new Map<string, Task[]>();
    for (const task of parentTasks) {
      const key = `${Number(task.isDone)}-${Number(task.isBacklog)}`;
      const group = groups.get(key) ?? [];
      group.push(task);
      groups.set(key, group);
    }
    return [...groups.values()].flatMap((group) => sortTasks(group, sort));
  })();
  const sortedFirstBacklogIndex = manualOrder ? firstBacklogIndex : sortedParentTasks.findIndex((task) => !task.isDone && task.isBacklog);
  const orderedChildren = (parent: Task) => manualOrder ? (childrenByParent.get(parent.id) ?? []) : sortTasks(childrenByParent.get(parent.id) ?? [], sort);

  function renderParentRows(parent: Task, parentIndex: number) {
    const children = orderedChildren(parent);
    const rows = [parent, ...children].map((task, index) => (
      <TaskRow
        key={task.id}
        task={task}
        disabled={saving}
        canMoveUp={!manualOrder || isTagView ? false : isTodayView ? index === 0 && !task.isDone && parentIndex > 0 : (index === 0 ? parentIndex > 0 && sortedParentTasks[parentIndex - 1].isDone === task.isDone && sortedParentTasks[parentIndex - 1].isBacklog === task.isBacklog : index > 1)}
        canMoveDown={!manualOrder || isTagView ? false : isTodayView ? index === 0 && !task.isDone && parentIndex < movableTodayCount - 1 : (index === 0 ? parentIndex < sortedParentTasks.length - 1 && sortedParentTasks[parentIndex + 1].isDone === task.isDone && sortedParentTasks[parentIndex + 1].isBacklog === task.isBacklog : index < children.length)}
        canAddSubtask={!parent.isDone && !(index === 0 && task.parentId !== null)}
        isNested={index > 0}
        projectTitle={isTodayView || isTagView ? projects.find((project) => project.id === task.projectId)?.title : undefined}
        todayDay={todayDay}
        onSetDueDay={setDueDay}
        onScheduleForToday={scheduleForToday}
        onSetDueWithTime={setDueWithTime}
        backlogEnabled={activeProject?.isEnableBacklog ?? false}
        onSetBacklog={setTaskBacklog}
        onUpdateTitle={updateTitle}
        onSetDone={setDone}
        onOpenDetails={(selectedTask) => setDetailTaskId(selectedTask.id)}
        completionSoundEnabled={completionSoundEnabled}
        onMoveTask={moveTask}
        onDuplicateTask={duplicateTask}
        availableProjects={projects.filter((project) => project.id !== task.projectId)}
        nestTargets={sortedParentTasks.filter((candidate) => !candidate.parentId && !candidate.isDone && candidate.id !== task.id && candidate.projectId === task.projectId)}
        onMoveToProject={moveTaskToProject}
        onPromoteSubtask={promoteSubtask}
        onNestTask={nestTask}
        onRequestDelete={setTaskToDelete}
        onRequestNotes={(selectedTask) => { setError(null); setNotesDraft(selectedTask.notes); setTaskToEditNotes(selectedTask); }}
        onRequestTags={(selectedTask) => { setError(null); setNewTagTitle(''); setTaskToTag(selectedTask); }}
        onRequestRepeat={setRepeatTask}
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
    if (!parent.isDone && !isTodayView && !isTagView && activeProject?.isEnableBacklog && parent.isBacklog && parentIndex === sortedFirstBacklogIndex) {
      rows.unshift(<li className="backlog-heading" key="backlog-heading">Backlog</li>);
    }
    return rows;
  }

  const activeRows = sortedParentTasks.flatMap((parent, parentIndex) => parent.isDone ? [] : renderParentRows(parent, parentIndex));
  const completedRows = sortedParentTasks.flatMap((parent, parentIndex) => parent.isDone ? renderParentRows(parent, parentIndex) : []);
  const hasActiveTasks = sortedParentTasks.some((parent) => !parent.isDone);

  return (
    <>
      {desktop && isTaskView && !isTagView && activeProject?.isEnableBacklog && <h2 className="list-section-heading">Tarefas</h2>}

      {isTaskView && <section aria-label="Lista de tarefas">
        <div className="task-list-toolbar">
          <span className="task-list-toolbar-label">{loading ? 'A carregar tarefas…' : `${openTaskCount} ${openTaskCount === 1 ? 'tarefa por concluir' : 'tarefas por concluir'}`}</span>
          <TaskSortControl id="task-list-sort" sort={sort} onChange={onSortChange} />
        </div>
        {loading ? (
          <p className="view-loading" role="status"><span className="dialog-spinner" aria-hidden="true" />A carregar tarefas…</p>
        ) : (
          <>
            {showEmptyState && <EmptyTaskState title={emptyTitle} description={emptyDescription} onAdd={openAddTask} />}
            {hasActiveTasks && <ul className="task-list task-list-active">{activeRows}</ul>}
            {completedCount > 0 && (
              <section className="task-completed-section" aria-label="Tarefas concluídas">
                <button type="button" className="task-completed-toggle" aria-expanded={showCompleted} onClick={() => setShowCompleted((current) => !current)}>
                  <Icon name={showCompleted ? 'expand_more' : 'chevron_right'} />
                  <span>Tarefas concluídas</span>
                  <span className="task-completed-count">{completedCount}</span>
                </button>
                {showCompleted && (
                  <ul className="task-list task-list-completed">
                    {completedRows}
                    <li className="task-completed-actions"><button type="button" className="archive-completed-button" disabled={saving} onClick={() => { if (isTodayView) setFinishDayOpen(true); else void archiveCompleted(); }}><Icon name="inventory_2" />{isTodayView ? 'Encerrar o dia' : 'Arquivar concluídas'}</button></li>
                  </ul>
                )}
              </section>
            )}
            {!isTagView && activeProject?.isEnableBacklog && backlogParents.length === 0 && openTaskCount > 0 && (
              <p className="backlog-empty">Backlog vazio.</p>
            )}
          </>
        )}
      </section>}
    </>
  );
}
