import { FormEvent, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { formatDuration, localDayBounds, localDayKey } from '../../lib/date';
import type { Task } from '../../types/task';

type Props = {
  todayDay: string;
  dayStart: string;
  refreshKey: number;
  onOpenTask: (task: Task) => void;
};

const weekdayNames = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];

export default function PlannerView({ todayDay, dayStart, refreshKey, onOpenTask }: Props) {
  const [offset, setOffset] = useState(0);
  const [days, setDays] = useState<Record<string, Task[]>>({});
  const [capacity, setCapacity] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addingDay, setAddingDay] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const visibleDays = useMemo(() => {
    const [year, month, day] = todayDay.split('-').map(Number);
    return Array.from({ length: 5 }, (_, index) => {
      const date = new Date(year, month - 1, day + offset + index);
      return { key: localDayKey(date), label: `${weekdayNames[date.getDay()]} ${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}` };
    });
  }, [todayDay, offset]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all(visibleDays.map(async ({ key }) => {
      const [year, month, day] = key.split('-').map(Number);
      const previous = localDayKey(new Date(year, month - 1, day - 1));
      const [tasks, review] = await Promise.all([
        invoke<Task[]>('list_today_tasks', { day: key, ...localDayBounds(key, dayStart) }),
        invoke<{ nextDayCapacityMin: number | null } | null>('get_day_review', { day: previous }),
      ]);
      return { key, tasks, minutes: review?.nextDayCapacityMin ?? 480 };
    }))
      .then((entries) => { if (active) { setDays(Object.fromEntries(entries.map(({ key, tasks }) => [key, tasks]))); setCapacity(Object.fromEntries(entries.map(({ key, minutes }) => [key, minutes]))); } })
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
          return (
            <section key={key} className="planner-day" aria-label={label}>
              <h2>{key === todayDay && <span className="planner-today-icon" aria-hidden="true">☼ </span>}{label}</h2>
              <p className="planner-capacity">Planeado: {estimate === 0 ? '0m' : formatDuration(estimate)} / Disponível: {formatDuration((capacity[key] ?? 480) * 60_000)}</p>
              {loading ? <p className="planner-empty">A carregar…</p> : tasks.length === 0 ? <p className="planner-empty">Nenhuma tarefa</p> : (
                <ul className="planner-tasks">{tasks.map((task) => <li key={task.id}><button type="button" className={task.isDone ? 'is-done' : ''} onClick={() => onOpenTask(task)}>{task.title}</button></li>)}</ul>
              )}
              {addingDay === key ? (
                <form className="planner-add-form" onSubmit={addTask}>
                  <input autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { setAddingDay(null); setDraft(''); } }} aria-label={`Nova tarefa para ${label}`} disabled={saving} />
                  <button type="submit" disabled={saving || !draft.trim()}>Adicionar</button>
                </form>
              ) : <button type="button" className="planner-add" onClick={() => { setDraft(''); setAddingDay(key); }}>＋ Adicionar</button>}
            </section>
          );
        })}
      </div>
    </section>
  );
}
