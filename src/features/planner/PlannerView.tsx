import { type DragEvent as ReactDragEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Icon from '../../components/Icon';
import { formatDuration, localDayBounds, localDayKey, logicalDayKey } from '../../lib/date';
import type { Task } from '../../types/task';
import { isTaskDrag, readDraggedTask, setDraggedTask } from '../schedule/taskDrag';

type Props = {
  todayDay: string;
  dayStart: string;
  refreshKey: number;
  onOpenTask: (task: Task) => void;
  onTasksChanged: () => void;
};

const weekdayNames = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];

export default function PlannerView({ todayDay, dayStart, refreshKey, onOpenTask, onTasksChanged }: Props) {
  const [offset, setOffset] = useState(0);
  const [days, setDays] = useState<Record<string, Task[]>>({});
  const [capacity, setCapacity] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addingDay, setAddingDay] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverDay, setDragOverDay] = useState<string | null>(null);
  const [movingTaskId, setMovingTaskId] = useState<string | null>(null);
  const loadedRangeRef = useRef('');

  const visibleDays = useMemo(() => {
    const [year, month, day] = todayDay.split('-').map(Number);
    return Array.from({ length: 5 }, (_, index) => {
      const date = new Date(year, month - 1, day + offset + index);
      return { key: localDayKey(date), label: `${weekdayNames[date.getDay()]} ${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}` };
    });
  }, [todayDay, offset]);

  useEffect(() => {
    let active = true;
    const rangeKey = visibleDays.map((day) => day.key).join(',');
    if (loadedRangeRef.current !== rangeKey) setLoading(true);
    Promise.all(visibleDays.map(async ({ key }) => {
      const [year, month, day] = key.split('-').map(Number);
      const previous = localDayKey(new Date(year, month - 1, day - 1));
      const [tasks, review] = await Promise.all([
        invoke<Task[]>('list_today_tasks', { day: key, ...localDayBounds(key, dayStart) }),
        invoke<{ nextDayCapacityMin: number | null } | null>('get_day_review', { day: previous }),
      ]);
      return { key, tasks, minutes: review?.nextDayCapacityMin ?? 480 };
    }))
      .then((entries) => { if (active) { loadedRangeRef.current = rangeKey; setDays(Object.fromEntries(entries.map(({ key, tasks }) => [key, tasks]))); setCapacity(Object.fromEntries(entries.map(({ key, minutes }) => [key, minutes]))); setError(null); } })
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
        {visibleDays.map(({ key, label }) => {
          const tasks = days[key] ?? [];
          const estimate = tasks.reduce((sum, task) => sum + (task.timeEstimate ?? 0), 0);
          const availableMs = (capacity[key] ?? 480) * 60_000;
          const isOver = availableMs > 0 && estimate > availableMs;
          const estimatePct = availableMs > 0 ? Math.min(100, Math.round((estimate / availableMs) * 100)) : 0;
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
                <h2>{key === todayDay && <Icon name="wb_sunny" className="planner-today-icon" />}{label}{key === todayDay && <span className="planner-today-badge">Hoje</span>}</h2>
                <p className="planner-capacity">
                  <span>Planeado <strong>{formatDuration(estimate)}</strong></span>
                  <span>Disponível <strong>{formatDuration(availableMs)}</strong></span>
                </p>
                <div className="planner-capacity-bar" aria-hidden="true"><span className={isOver ? 'is-over' : ''} style={{ width: `${estimatePct}%` }} /></div>
              </header>
              <div className="planner-day-body">
                {loading ? <p className="planner-empty planner-loading" role="status"><span className="dialog-spinner" aria-hidden="true" />A carregar…</p> : tasks.length === 0 ? <p className="planner-empty">Nenhuma tarefa</p> : (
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
    </section>
  );
}
