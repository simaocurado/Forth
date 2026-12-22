import { type DragEvent as ReactDragEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Icon from '../../components/Icon';
import { formatDuration, localDayBounds, localDayKey, logicalDayKey } from '../../lib/date';
import type { Task } from '../../types/task';
import { isTaskDrag, readDraggedTask, setDraggedTask } from '../schedule/taskDrag';
import PlannerCapacityDialog from './PlannerCapacityDialog';

type Props = {
  todayDay: string;
  dayStart: string;
  refreshKey: number;
  onOpenTask: (task: Task) => void;
  onTasksChanged: () => void;
};

type CalendarBlock = { id: string; title: string; day: string | null; weekday: number | null; startMinute: number; endMinute: number; source: string; externalUid: string | null };
type CapacityDialogState = { dayKey: string; previousDay: string; dayLabel: string; minutes: number };

const weekdayNames = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const pad = (value: number) => String(value).padStart(2, '0');
const timeText = (minute: number) => `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;

export default function PlannerView({ todayDay, dayStart, refreshKey, onOpenTask, onTasksChanged }: Props) {
  const [offset, setOffset] = useState(0);
  const [days, setDays] = useState<Record<string, Task[]>>({});
  const [blocks, setBlocks] = useState<CalendarBlock[]>([]);
  const [capacity, setCapacity] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addingDay, setAddingDay] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverDay, setDragOverDay] = useState<string | null>(null);
  const [movingTaskId, setMovingTaskId] = useState<string | null>(null);
  const [capacityDialog, setCapacityDialog] = useState<CapacityDialogState | null>(null);
  const loadedRangeRef = useRef('');

  const visibleDays = useMemo(() => {
    const [year, month, day] = todayDay.split('-').map(Number);
    return Array.from({ length: 5 }, (_, index) => {
      const date = new Date(year, month - 1, day + offset + index);
      const previous = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
      return {
        key: localDayKey(date),
        previousKey: localDayKey(previous),
        weekday: date.getDay(),
        label: `${weekdayNames[date.getDay()]} ${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`,
      };
    });
  }, [todayDay, offset]);

  useEffect(() => {
    let active = true;
    const rangeKey = visibleDays.map((day) => day.key).join(',');
    if (loadedRangeRef.current !== rangeKey) setLoading(true);
    Promise.all([
      invoke<CalendarBlock[]>('list_calendar_blocks'),
      Promise.all(visibleDays.map(async ({ key, previousKey }) => {
        const [tasks, review] = await Promise.all([
          invoke<Task[]>('list_today_tasks', { day: key, ...localDayBounds(key, dayStart) }),
          invoke<{ nextDayCapacityMin: number | null } | null>('get_day_review', { day: previousKey }),
        ]);
        return { key, tasks, minutes: review?.nextDayCapacityMin ?? 480 };
      })),
    ])
      .then(([nextBlocks, entries]) => {
        if (!active) return;
        loadedRangeRef.current = rangeKey;
        setBlocks(nextBlocks);
        setDays(Object.fromEntries(entries.map(({ key, tasks }) => [key, tasks])));
        setCapacity(Object.fromEntries(entries.map(({ key, minutes }) => [key, minutes])));
        setError(null);
      })
      .catch((cause: unknown) => { if (active) setError(String(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [visibleDays, dayStart, refreshKey]);

  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!addingDay || !draft.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await invoke<Task>('create_task_for_today', { title: draft, day: addingDay });
      const dayTasks = await invoke<Task[]>('list_today_tasks', { day: addingDay, ...localDayBounds(addingDay, dayStart) });
      setDays((current) => ({ ...current, [addingDay]: dayTasks }));
      setDraft('');
      setAddingDay(null);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function saveCapacity(minutes: number) {
    if (!capacityDialog) return;
    await invoke('set_next_day_capacity', { day: capacityDialog.previousDay, capacityMin: minutes });
    setCapacity((current) => ({ ...current, [capacityDialog.dayKey]: minutes }));
  }

  async function moveTaskToDay(event: ReactDragEvent<HTMLElement>, targetKey: string) {
    event.preventDefault();
    setDragOverDay(null);
    const dragged = readDraggedTask(event.dataTransfer);
    setDraggingTaskId(null);
    if (!dragged || movingTaskId) return;
    const sourceEntry = Object.entries(days).find(([, list]) => list.some((task) => task.id === dragged.id));
    const sourceKey = sourceEntry?.[0];
    if (sourceKey === targetKey) return;
    const sourceTask = sourceEntry?.[1].find((task) => task.id === dragged.id);
    const dueWithTime = sourceTask?.dueWithTime ?? dragged.dueWithTime ?? null;
    setMovingTaskId(dragged.id);
    setError(null);
    try {
      let updated: Task;
      if (dueWithTime !== null) {
        const sourceLogicalDay = sourceKey ?? logicalDayKey(new Date(dueWithTime), dayStart);
        const sourceStartMs = localDayBounds(sourceLogicalDay, dayStart).startMs;
        const offsetInDay = dueWithTime - sourceStartMs;
        const targetStartMs = localDayBounds(targetKey, dayStart).startMs;
        updated = await invoke<Task>('set_task_due_with_time', { id: dragged.id, dueWithTime: targetStartMs + offsetInDay });
      } else {
        updated = await invoke<Task>('set_task_due_day', { id: dragged.id, dueDay: targetKey });
      }
      setDays((current) => {
        const next: Record<string, Task[]> = {};
        for (const [key, list] of Object.entries(current)) {
          next[key] = list.filter((task) => task.id !== updated.id);
        }
        next[targetKey] = [...(next[targetKey] ?? []), updated];
        return next;
      });
      onTasksChanged();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setMovingTaskId(null);
    }
  }

  return (
    <section className="planner-view" aria-label="Planeador">
      <div className="planner-navigation">
        <button type="button" onClick={() => setOffset((value) => value - 1)} aria-label="Dia anterior">‹</button>
        <button type="button" onClick={() => setOffset(0)} disabled={offset === 0}>Hoje</button>
        <button type="button" onClick={() => setOffset((value) => value + 1)} aria-label="Dia seguinte">›</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="planner-days">
        {visibleDays.map(({ key, previousKey, weekday, label }) => {
          const tasks = days[key] ?? [];
          const dayBlocks = blocks
            .filter((block) => block.day === key || (block.weekday !== null && block.weekday === weekday))
            .sort((left, right) => left.startMinute - right.startMinute || left.title.localeCompare(right.title));
          const tasksMs = tasks.reduce((sum, task) => sum + (task.timeEstimate ?? 0), 0);
          const blocksMs = dayBlocks.reduce((sum, block) => sum + Math.max(0, block.endMinute - block.startMinute) * 60_000, 0);
          const plannedMs = tasksMs + blocksMs;
          const availableMinutes = capacity[key] ?? 480;
          const availableMs = availableMinutes * 60_000;
          const isOver = availableMs === 0 ? plannedMs > 0 : plannedMs > availableMs;
          const plannedPct = availableMs > 0 ? Math.min(100, Math.round((plannedMs / availableMs) * 100)) : plannedMs > 0 ? 100 : 0;
          return (
            <section
              key={key}
              className={`planner-day${dragOverDay === key ? ' is-drop-target' : ''}`}
              aria-label={label}
              aria-current={key === todayDay ? 'date' : undefined}
              onDragOver={(event) => {
                if (!isTaskDrag(event.dataTransfer)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = event.dataTransfer.effectAllowed === 'copy' ? 'copy' : 'move';
                if (dragOverDay !== key) setDragOverDay(key);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOverDay((current) => current === key ? null : current);
              }}
              onDrop={(event) => void moveTaskToDay(event, key)}
            >
              <header className="planner-day-head">
                <div className="planner-day-title-row">
                  <h2>{key === todayDay && <Icon name="wb_sunny" className="planner-today-icon" />}{label}{key === todayDay && <span className="planner-today-badge">Hoje</span>}</h2>
                  <button
                    type="button"
                    className="planner-day-settings"
                    onClick={() => setCapacityDialog({ dayKey: key, previousDay: previousKey, dayLabel: label, minutes: availableMinutes })}
                    aria-label={`Configurar tempo disponível para ${label}`}
                    title="Configurar tempo disponível"
                  >
                    <Icon name="settings" />
                  </button>
                </div>
                <p className="planner-capacity" title={blocksMs > 0 ? `Tarefas ${formatDuration(tasksMs)} · Blocos pessoais ${formatDuration(blocksMs)}` : undefined}>
                  <span>Planeado <strong>{formatDuration(plannedMs)}</strong></span>
                  <span>Disponível <strong>{formatDuration(availableMs)}</strong></span>
                </p>
                <div className="planner-capacity-bar" aria-hidden="true"><span className={isOver ? 'is-over' : ''} style={{ width: `${plannedPct}%` }} /></div>
              </header>
              <div className="planner-day-body">
                {loading ? <p className="planner-empty planner-loading" role="status"><span className="dialog-spinner" aria-hidden="true" />A carregar…</p> : (
                  <>
                    {dayBlocks.length > 0 && (
                      <ul className="planner-blocks" aria-label={`Blocos pessoais de ${label}`}>
                        {dayBlocks.map((block) => (
                          <li key={block.id} className="planner-block">
                            <span className="planner-block-icon"><Icon name="schedule" /></span>
                            <span className="planner-block-text">
                              <strong>{block.title}</strong>
                              <small>{timeText(block.startMinute)}–{timeText(block.endMinute)} · {formatDuration(Math.max(0, block.endMinute - block.startMinute) * 60_000)}{block.weekday !== null ? ' · semanal' : ''}</small>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {tasks.length === 0 ? <p className="planner-empty">{dayBlocks.length > 0 ? 'Sem tarefas' : 'Nenhuma tarefa'}</p> : (
                      <ul className="planner-tasks">
                        {tasks.map((task) => (
                          <li key={task.id}>
                            <button
                              type="button"
                              className={`${task.isDone ? 'is-done' : ''}${draggingTaskId === task.id ? ' is-dragging' : ''}`.trim()}
                              draggable
                              title="Arrasta para outro dia · Clica para abrir"
                              onDragStart={(event) => {
                                event.dataTransfer.effectAllowed = 'move';
                                setDraggedTask(event.dataTransfer, { id: task.id, title: task.title, dueWithTime: task.dueWithTime });
                                setDraggingTaskId(task.id);
                                setDragOverDay(null);
                              }}
                              onDragEnd={() => { setDraggingTaskId(null); setDragOverDay(null); }}
                              onClick={() => onOpenTask(task)}
                            >
                              <span className="planner-task-title">{task.title}</span>
                              {(task.timeEstimate !== null || task.timeSpent > 0) && (
                                <span className="planner-task-meta">
                                  {task.timeEstimate !== null && <span>de {formatDuration(task.timeEstimate)}</span>}
                                  {task.timeSpent > 0 && <span>{formatDuration(task.timeSpent)} feitos</span>}
                                </span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
                {addingDay === key ? (
                  <form className="planner-add-form" onSubmit={addTask}>
                    <input autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { setAddingDay(null); setDraft(''); } }} aria-label={`Nova tarefa para ${label}`} placeholder="Nova tarefa" disabled={saving} />
                    <button type="submit" disabled={saving || !draft.trim()}>Adicionar</button>
                  </form>
                ) : <button type="button" className="planner-add" onClick={() => { setDraft(''); setAddingDay(key); }}><Icon name="add" />Adicionar tarefa</button>}
              </div>
            </section>
          );
        })}
      </div>
      {capacityDialog && (
        <PlannerCapacityDialog
          dayLabel={capacityDialog.dayLabel}
          initialMinutes={capacityDialog.minutes}
          onClose={() => setCapacityDialog(null)}
          onSave={saveCapacity}
        />
      )}
    </section>
  );
}
