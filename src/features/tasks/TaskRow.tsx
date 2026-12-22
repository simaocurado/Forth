import { useEffect, useRef, useState } from 'react';
import type { Task } from '../../types/task';
import type { Project } from '../../types/project';
import { formatClock, formatDuration, localDateTimeInput } from '../../lib/date';
import Icon from '../../components/Icon';
import TaskScheduleDialog from './TaskScheduleDialog';
import { prepareCompletionSound } from './completionSound';
import { setDraggedTask } from '../schedule/taskDrag';

type Props = {
  task: Task;
  disabled: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canAddSubtask: boolean;
  isNested: boolean;
  projectTitle?: string;
  todayDay: string;
  onSetDueDay: (id: string, dueDay: string | null) => Promise<void>;
  onScheduleForToday: (id: string) => Promise<void>;
  onSetDueWithTime: (id: string, dueWithTime: number | null) => Promise<void>;
  onSetTimeEstimate: (id: string, timeEstimate: number | null) => Promise<void>;
  backlogEnabled: boolean;
  onSetBacklog: (id: string, isBacklog: boolean) => Promise<void>;
  onUpdateTitle: (id: string, title: string) => Promise<boolean>;
  onSetDone: (id: string, isDone: boolean) => Promise<boolean>;
  onOpenDetails: (task: Task) => void;
  completionSoundEnabled: boolean;
  onMoveTask: (id: string, direction: 'up' | 'down' | 'top' | 'bottom') => Promise<void>;
  onDuplicateTask: (id: string) => Promise<void>;
  availableProjects: Project[];
  nestTargets: Task[];
  onMoveToProject: (id: string, projectId: string) => Promise<void>;
  onPromoteSubtask: (id: string) => Promise<void>;
  onNestTask: (id: string, parentId: string) => Promise<void>;
  onRequestDelete: (task: Task) => void;
  onRequestNotes: (task: Task) => void;
  onRequestTags: (task: Task) => void;
  onRequestRepeat: (task: Task) => void;
  timerRunning: boolean;
  elapsedMs: number;
  todayMs: number;
  onStartTimer: (id: string) => Promise<void>;
  onStopTimer: () => Promise<void>;
  onRequestAddSubtask: (task: Task, origin: HTMLLIElement) => void;
};

export default function TaskRow({
  task,
  disabled,
  canMoveUp,
  canMoveDown,
  canAddSubtask,
  isNested,
  projectTitle,
  todayDay,
  onSetDueDay,
  onScheduleForToday,
  onSetDueWithTime,
  onSetTimeEstimate,
  backlogEnabled,
  onSetBacklog,
  onUpdateTitle,
  onSetDone,
  onOpenDetails,
  completionSoundEnabled,
  onMoveTask,
  onDuplicateTask,
  availableProjects,
  nestTargets,
  onMoveToProject,
  onPromoteSubtask,
  onNestTask,
  onRequestDelete,
  onRequestNotes,
  onRequestTags,
  onRequestRepeat,
  timerRunning,
  elapsedMs,
  todayMs,
  onStartTimer,
  onStopTimer,
  onRequestAddSubtask,
}: Props) {
  const row = useRef<HTMLLIElement>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.title);
  const cancelling = useRef(false);
  const saving = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [nestPickerOpen, setNestPickerOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  async function changeDone(next: boolean) {
    if (completing) return;
    if (next) {
      if (completionSoundEnabled) prepareCompletionSound();
      setCompleting(true);
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise((resolve) => window.setTimeout(resolve, 190));
    }
    await onSetDone(task.id, next);
    setCompleting(false);
  }

  const scheduledDay = task.dueDay ?? (task.dueWithTime === null ? null : localDateTimeInput(task.dueWithTime).slice(0, 10));
  const scheduledForToday = scheduledDay === todayDay;
  const scheduleLabel = scheduledDay ? scheduledForToday ? 'Hoje' : `${scheduledDay.slice(8, 10)}/${scheduledDay.slice(5, 7)}` : null;
  const dueTime = task.dueWithTime === null ? null : new Date(task.dueWithTime).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  const isOverdue = scheduledDay !== null && scheduledDay < todayDay && !task.isDone;
  function scheduleClick() {
    if (scheduledDay) setScheduleOpen((open) => !open);
    else void onScheduleForToday(task.id);
  }

  useEffect(() => {
    if (!menuPosition) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuPosition(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuPosition(null);
        row.current?.focus();
      }
    };
    const closeOnScroll = (event: Event) => {
      if (!(event.target instanceof Node && menuRef.current?.contains(event.target))) setMenuPosition(null);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('scroll', closeOnScroll, true);
    requestAnimationFrame(() => menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus());
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('scroll', closeOnScroll, true);
    };
  }, [menuPosition, projectPickerOpen]);

  function openMenu(x: number, y: number) {
    if (disabled || editing) return;
    setProjectPickerOpen(false);
    setNestPickerOpen(false);
    setMenuPosition({
      x: Math.max(8, Math.min(x, window.innerWidth - 216)),
      y: Math.max(8, Math.min(y, window.innerHeight - 430)),
    });
  }

  function closeMenu() {
    setMenuPosition(null);
    setProjectPickerOpen(false);
    setNestPickerOpen(false);
    row.current?.focus();
  }

  function startEditing() {
    setDraft(task.title);
    setEditing(true);
  }

  async function finishEditing() {
    if (saving.current) return;
    if (cancelling.current) {
      cancelling.current = false;
      setEditing(false);
      return;
    }
    if (!draft.trim() || draft.trim() === task.title) {
      setEditing(false);
      return;
    }

    saving.current = true;
    try {
      if (await onUpdateTitle(task.id, draft)) setEditing(false);
    } finally {
      saving.current = false;
    }
  }

  async function move(direction: 'up' | 'down' | 'top' | 'bottom') {
    await onMoveTask(task.id, direction);
    requestAnimationFrame(() => row.current?.focus());
  }

  return (
    <li
      id={`task-${task.id}`}
      ref={row}
      className={`${task.isDone ? 'task-row is-done' : 'task-row'}${completing ? ' is-completing' : ''}`}
      data-subtask={isNested ? 'true' : undefined}
      draggable={!disabled && !editing}
      onDragStart={(event) => {
        if (editing || disabled || (event.target as HTMLElement).closest('input, textarea, button:not(.task-title)')) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = 'copy';
        setDraggedTask(event.dataTransfer, { id: task.id, title: task.title, dueWithTime: task.dueWithTime });
      }}
      tabIndex={0}
      onContextMenu={(event) => {
        if (editing) return;
        event.preventDefault();
        const bounds = event.currentTarget.getBoundingClientRect();
        openMenu(event.clientX || bounds.left + 24, event.clientY || bounds.bottom);
      }}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
          event.preventDefault();
          const bounds = event.currentTarget.getBoundingClientRect();
          openMenu(bounds.left + 24, bounds.bottom);
        } else if (event.target === event.currentTarget && event.altKey && event.key === 'ArrowUp' && canMoveUp) {
          event.preventDefault();
          void move('up');
        } else if (event.target === event.currentTarget && event.altKey && event.key === 'ArrowDown' && canMoveDown) {
          event.preventDefault();
          void move('down');
        } else if (event.target === event.currentTarget && event.key === 'Backspace') {
          event.preventDefault();
          onRequestDelete(task);
        } else if (event.target === event.currentTarget && canAddSubtask && event.key.toLowerCase() === 'a' && !event.altKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          if (row.current) onRequestAddSubtask(task, row.current);
        }
      }}
    >
      <input
        type="checkbox"
        checked={task.isDone}
        disabled={disabled || completing}
        onChange={(event) => void changeDone(event.target.checked)}
        aria-label={task.isDone ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
      />
      <div className="task-main">
        {editing ? (
          <textarea
            autoFocus
            aria-label="Título da tarefa"
            value={draft}
            rows={1}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => void finishEditing()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                cancelling.current = true;
                event.currentTarget.blur();
              } else if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
          />
        ) : (
          <button
            className="task-title"
            type="button"
            disabled={disabled}
            onClick={startEditing}
            aria-label={`Editar ${task.title}`}
          >
            {task.title}
          </button>
        )}
        {(projectTitle || task.notes || task.tags.length > 0 || timerRunning || task.timeSpent > 0 || todayMs > 0 || task.timeEstimate !== null) && (
          <div className="task-inline-meta">
            {projectTitle && <span className="task-meta task-project"><Icon name="folder" />{projectTitle}</span>}
            {(timerRunning || task.timeSpent > 0) && (
              <button
                className={timerRunning ? 'task-timer is-running' : 'task-timer'}
                type="button"
                disabled={disabled}
                onClick={() => (timerRunning ? void onStopTimer() : void onStartTimer(task.id))}
                aria-label={timerRunning ? `Parar contagem de ${task.title}` : `Iniciar contagem de ${task.title}`}
              >
                <Icon name={timerRunning ? 'pause' : 'play_arrow'} />
                {timerRunning ? formatClock(task.timeSpent + elapsedMs) : formatDuration(task.timeSpent)}
              </button>
            )}
            {todayMs > 0 && <span className="task-meta task-today">hoje {formatDuration(todayMs)}</span>}
            {task.timeEstimate !== null && <span className="task-meta task-estimate">de {formatDuration(task.timeEstimate)}</span>}
            {task.notes && <button className="task-notes-indicator" type="button" disabled={disabled} onClick={() => onRequestNotes(task)} aria-label={`Editar notas de ${task.title}`}><Icon name="notes" />Notas</button>}
            {task.tags.length > 0 && (
              <span className="task-tags">
                {task.tags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    className="tag-chip"
                    disabled={disabled}
                    onClick={() => onRequestTags(task)}
                    aria-label={`Etiqueta ${tag.title} em ${task.title}`}
                  >
                    <Icon name="label" />{tag.title}
                  </button>
                ))}
              </span>
            )}
          </div>
        )}
      </div>
      <div className={scheduledDay ? 'task-row-side has-due' : 'task-row-side'}>
        <div className="task-row-quick-actions" aria-label={`Ações rápidas de ${task.title}`}>
          <button type="button" disabled={disabled} onClick={() => timerRunning ? void onStopTimer() : void onStartTimer(task.id)} aria-label={timerRunning ? `Parar cronómetro de ${task.title}` : `Iniciar cronómetro de ${task.title}`} title={timerRunning ? 'Parar cronómetro' : 'Iniciar cronómetro'}><Icon name={timerRunning ? 'pause' : 'play_arrow'} /></button>
          {!scheduledDay && <div className="task-row-schedule-wrap"><button type="button" disabled={disabled} className="task-row-schedule-button" onClick={scheduleClick} aria-label={`Agendar ${task.title} para hoje`} title="Agendar para hoje"><Icon name="wb_sunny" /></button></div>}
          <button type="button" disabled={disabled} onClick={() => onOpenDetails(task)} aria-label={`Abrir detalhes de ${task.title}`} title="Abrir detalhes"><Icon name="dock_to_right" /></button>
        </div>
        {scheduledDay && (
          <div className="task-row-schedule-wrap">
            <button
              type="button"
              disabled={disabled}
              className={`task-due-badge${scheduledForToday ? ' is-today' : ''}${isOverdue ? ' is-overdue' : ''}`}
              onClick={scheduleClick}
              aria-label={scheduledForToday ? `Alterar agendamento de ${task.title}: hoje${dueTime ? ` às ${dueTime}` : ''}` : `Alterar agendamento de ${task.title}: ${scheduleLabel}${dueTime ? ` às ${dueTime}` : ''}`}
              aria-expanded={scheduleOpen}
              title={scheduledDay ? `Agendada para ${scheduledForToday ? 'hoje' : scheduleLabel}${dueTime ? ` às ${dueTime}` : ''} · Alterar` : 'Agendar para hoje'}
            >
              <Icon name={scheduledForToday ? 'wb_sunny' : 'event'} />
              <span>{scheduleLabel}</span>
              {dueTime && <small>{dueTime}</small>}
            </button>
            {scheduleOpen && <TaskScheduleDialog task={task} todayDay={todayDay} onClose={() => setScheduleOpen(false)} onSetDueDay={onSetDueDay} onSetDueWithTime={onSetDueWithTime} onRequestRepeat={onRequestRepeat} />}
          </div>
        )}
      </div>
      {menuPosition && (
        <div
          ref={menuRef}
          className="task-context-menu"
          role="menu"
          aria-label={`Ações de ${task.title}`}
          style={{ left: menuPosition.x, top: menuPosition.y, maxHeight: Math.max(0, window.innerHeight - menuPosition.y - 8) }}
          onContextMenu={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            const next = event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
            items[next]?.focus();
          }}
        >
          {projectPickerOpen ? (
            <>
              <button role="menuitem" type="button" onClick={() => setProjectPickerOpen(false)}>← Voltar às ações</button>
              <div className="task-menu-separator" role="separator" />
              {availableProjects.map((project) => (
                <button key={project.id} role="menuitem" type="button" title={project.title} onClick={() => { closeMenu(); void onMoveToProject(task.id, project.id); }}>
                  {project.title}
                </button>
              ))}
            </>
          ) : nestPickerOpen ? (
            <>
              <button role="menuitem" type="button" onClick={() => setNestPickerOpen(false)}>← Voltar às ações</button>
              <div className="task-menu-separator" role="separator" />
              {nestTargets.map((target) => (
                <button key={target.id} role="menuitem" type="button" title={target.title} onClick={() => { closeMenu(); void onNestTask(task.id, target.id); }}>
                  {target.title}
                </button>
              ))}
            </>
          ) : (
            <>
              <button role="menuitem" type="button" onClick={() => { closeMenu(); startEditing(); }}>Editar título</button>
              <button role="menuitem" type="button" onClick={() => { closeMenu(); void changeDone(!task.isDone); }}>{task.isDone ? 'Reabrir' : 'Concluir'}</button>
              <button role="menuitem" type="button" onClick={() => { closeMenu(); onRequestNotes(task); }}>Editar notas</button>
              <button role="menuitem" type="button" onClick={() => { closeMenu(); onRequestTags(task); }}>Etiquetas…</button>
              {!task.parentId && <button role="menuitem" type="button" onClick={() => { closeMenu(); onRequestRepeat(task); }}>Repetir…</button>}
              {timerRunning
                ? <button role="menuitem" type="button" onClick={() => { closeMenu(); void onStopTimer(); }}>Parar contagem</button>
                : <button role="menuitem" type="button" onClick={() => { closeMenu(); void onStartTimer(task.id); }}>Iniciar contagem</button>}
              <label className="task-menu-date">Data
                <input type="date" defaultValue={task.dueDay ?? ''} onChange={(event) => { const day = event.target.value || null; closeMenu(); void onSetDueDay(task.id, day); }} />
              </label>
              <label className="task-menu-date">Estimativa (min)
                <input type="number" min="0" step="5" defaultValue={task.timeEstimate !== null ? Math.round(task.timeEstimate / 60_000) : ''} onChange={(event) => { const raw = event.target.value.trim(); const minutes = raw === '' ? null : Number(raw); if (minutes !== null && (!Number.isFinite(minutes) || minutes < 0)) return; closeMenu(); void onSetTimeEstimate(task.id, minutes === null ? null : Math.round(minutes * 60_000)); }} />
              </label>
              <label className="task-menu-date">Data e hora
                <input type="datetime-local" defaultValue={task.dueWithTime !== null ? localDateTimeInput(task.dueWithTime) : `${task.dueDay ?? todayDay}T09:00`} onChange={(event) => { const timestamp = new Date(event.target.value).getTime(); if (!Number.isFinite(timestamp)) return; closeMenu(); void onSetDueWithTime(task.id, timestamp); }} />
              </label>
              {(task.dueDay !== todayDay || task.dueWithTime !== null) && <button role="menuitem" type="button" onClick={() => { closeMenu(); void onScheduleForToday(task.id); }}>Agendar para hoje</button>}
              {(task.dueDay || task.dueWithTime !== null) && <button role="menuitem" type="button" onClick={() => { closeMenu(); void onSetDueDay(task.id, null); }}>Limpar data</button>}
              {!task.parentId && canAddSubtask && <button role="menuitem" type="button" onClick={() => { closeMenu(); if (row.current) onRequestAddSubtask(task, row.current); }}>Adicionar subtarefa</button>}
              {!task.parentId && !task.isDone && <button role="menuitem" type="button" onClick={() => { closeMenu(); void onDuplicateTask(task.id); }}>Duplicar</button>}
              {!task.parentId && availableProjects.length > 0 && <button role="menuitem" type="button" onClick={() => setProjectPickerOpen(true)}>Mover para outro projeto…</button>}
              {!task.parentId && !task.isDone && nestTargets.length > 0 && <button role="menuitem" type="button" onClick={() => setNestPickerOpen(true)}>Mover para dentro de…</button>}
              {!task.parentId && backlogEnabled && <button role="menuitem" type="button" onClick={() => { closeMenu(); void onSetBacklog(task.id, !task.isBacklog); }}>{task.isBacklog ? 'Mover para tarefas' : 'Mover para backlog'}</button>}
              {task.parentId && <button role="menuitem" type="button" onClick={() => { closeMenu(); void onPromoteSubtask(task.id); }}>Converter em tarefa principal</button>}
              <div className="task-menu-separator" role="separator" />
              <button role="menuitem" type="button" disabled={!canMoveUp} onClick={() => { closeMenu(); void move('up'); }}>Mover para cima</button>
              <button role="menuitem" type="button" disabled={!canMoveDown} onClick={() => { closeMenu(); void move('down'); }}>Mover para baixo</button>
              <button role="menuitem" type="button" disabled={!canMoveUp} onClick={() => { closeMenu(); void move('top'); }}>Mover para o início</button>
              <button role="menuitem" type="button" disabled={!canMoveDown} onClick={() => { closeMenu(); void move('bottom'); }}>Mover para o fim</button>
              <div className="task-menu-separator" role="separator" />
              <button role="menuitem" type="button" className="task-menu-delete" onClick={() => { closeMenu(); onRequestDelete(task); }}>Eliminar…</button>
            </>
          )}
        </div>
      )}
    </li>
  );
}
