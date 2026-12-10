import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { localDayBounds, localDayKey } from './date';
import type { Task } from './types/task';

type Props = {
  todayDay: string;
  dayStart: string;
  refreshKey: number;
  onOpenTask: (task: Task) => void;
};

const weekdayNames = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const hourHeight = 108;

export default function ScheduleView({ todayDay, dayStart, refreshKey, onOpenTask }: Props) {
  const [offset, setOffset] = useState(0);
  const [days, setDays] = useState<Record<string, Task[]>>({});
  const [error, setError] = useState<string | null>(null);
  const startHour = Math.max(7, Math.min(15, new Date().getHours() - 1));
  const hours = Array.from({ length: 8 }, (_, index) => startHour + index);
  const visibleDays = useMemo(() => {
    const [year, month, day] = todayDay.split('-').map(Number);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(year, month - 1, day + offset * 7 + index);
      return { key: localDayKey(date), label: `${String(date.getDate()).padStart(2, '0')} ${weekdayNames[date.getDay()]}` };
    });
  }, [todayDay, offset]);

  useEffect(() => {
    let active = true;
    setError(null);
    Promise.all(visibleDays.map(async ({ key }) => [key, await invoke<Task[]>('list_today_tasks', { day: key, ...localDayBounds(key, dayStart) })] as const))
      .then((entries) => { if (active) setDays(Object.fromEntries(entries)); })
      .catch((cause: unknown) => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [visibleDays, dayStart, refreshKey]);

  return (
    <section className="schedule-view" aria-label="Horário semanal">
      <div className="schedule-toolbar">
        <div className="schedule-mode" aria-label="Vista de horário"><span aria-current="page">▥</span></div>
        <button type="button" onClick={() => setOffset((value) => value - 1)} aria-label="Semana anterior">‹</button>
        <button type="button" onClick={() => setOffset(0)} disabled={offset === 0}>☼</button>
        <button type="button" onClick={() => setOffset((value) => value + 1)} aria-label="Semana seguinte">›</button>
        <strong>{visibleDays[0].key.slice(5).replace('-', '/')} – {visibleDays[6].key.slice(5).replace('-', '/')}</strong>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="schedule-scroll">
        <div className="schedule-head"><span />{visibleDays.map((day) => <span key={day.key} className={day.key === todayDay ? 'is-today' : ''}>{day.label}</span>)}</div>
        <div className="schedule-grid" style={{ height: hours.length * hourHeight }}>
          <div className="schedule-hours">{hours.map((hour, index) => <span key={hour} style={{ top: index * hourHeight }}>{String(hour).padStart(2, '0')}:00</span>)}</div>
          {visibleDays.map(({ key }) => (
            <div key={key} className="schedule-day-column">
              {hours.map((hour, index) => <div key={hour} className="schedule-hour-line" style={{ top: index * hourHeight }} />)}
              {key === todayDay && <div className="schedule-now" style={{ top: Math.max(0, Math.min(hours.length * hourHeight, (new Date().getHours() - startHour + new Date().getMinutes() / 60) * hourHeight)) }} />}
              {(days[key] ?? []).filter((task) => task.dueWithTime !== null).map((task) => {
                const date = new Date(task.dueWithTime!);
                const top = (date.getHours() - startHour + date.getMinutes() / 60) * hourHeight;
                if (top < 0 || top >= hours.length * hourHeight) return null;
                return <button key={task.id} type="button" className="schedule-event" style={{ top }} onClick={() => onOpenTask(task)} title={task.title}>{task.title}</button>;
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
