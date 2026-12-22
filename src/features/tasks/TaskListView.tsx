import { type Dispatch, type FormEvent, type RefObject, type SetStateAction } from 'react';
import type { Project } from '../../types/project';
import type { Tag } from '../../types/tag';
import type { Task } from '../../types/task';
import type { Timer } from '../../types/timer';
import Icon from '../../components/Icon';
import TaskRow from './TaskRow';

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
  firstCompletedIndex: number;
  firstBacklogIndex: number;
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
  setTimeEstimate: (id: string, timeEstimate: number | null) => Promise<void>;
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
  firstCompletedIndex,
  firstBacklogIndex,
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
  setTimeEstimate,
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
  return (
    <>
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
              ? `Ainda não há tarefas com a etiqueta #${activeTag?.title ?? ''}.`
              : isTodayView
                ? 'Ainda não tens tarefas para hoje.'
                : 'Ainda não há tarefas neste projeto. Use o + no cabeçalho para adicionar.'}
          </p>
        ) : (
          <ul className="task-list">
            {parentTasks.flatMap((parent, parentIndex) => {
              const completedHeading = parentIndex === firstCompletedIndex ? <li className="task-completed-heading" key="completed-heading"><button type="button" aria-expanded={showCompleted} onClick={() => setShowCompleted((current) => !current)}><Icon name={showCompleted ? 'expand_more' : 'chevron_right'} />Tarefas concluídas ({completedCount})</button></li> : null;
              if (parent.isDone && !showCompleted) return completedHeading ? [completedHeading] : [];
              const children = childrenByParent.get(parent.id) ?? [];
              const rows = [parent, ...children].map((task, index) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  disabled={saving}
                  canMoveUp={isTagView ? false : isTodayView ? index === 0 && !task.isDone && parentIndex > 0 : (index === 0 ? parentIndex > 0 && parentTasks[parentIndex - 1].isDone === task.isDone && parentTasks[parentIndex - 1].isBacklog === task.isBacklog : index > 1)}
                  canMoveDown={isTagView ? false : isTodayView ? index === 0 && !task.isDone && parentIndex < movableTodayCount - 1 : (index === 0 ? parentIndex < parentTasks.length - 1 && parentTasks[parentIndex + 1].isDone === task.isDone && parentTasks[parentIndex + 1].isBacklog === task.isBacklog : index < children.length)}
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
                  onOpenDetails={(selectedTask) => setDetailTaskId(selectedTask.id)}
                  completionSoundEnabled={completionSoundEnabled}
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
              if (!isTodayView && !isTagView && activeProject?.isEnableBacklog && parent.isBacklog && parentIndex === firstBacklogIndex) {
                rows.unshift(<li className="backlog-heading" key="backlog-heading">Backlog</li>);
              }
              if (completedHeading) rows.unshift(completedHeading);
              return rows;
            })}
            {completedCount > 0 && showCompleted && <li className="task-completed-actions"><button type="button" className="archive-completed-button" disabled={saving} onClick={() => { if (isTodayView) setFinishDayOpen(true); else void archiveCompleted(); }}><Icon name="inventory_2" />{isTodayView ? 'Encerrar o dia' : 'Arquivar concluídas'}</button></li>}
          </ul>
        )}
        {!isTagView && activeProject?.isEnableBacklog && backlogParents.length === 0 && !loading && (
          <p className="backlog-empty">Backlog vazio.</p>
        )}
      </section>}
    </>
  );
}
