import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { localDayBounds } from '../../lib/date';
import type { Task } from '../../types/task';
import type { TaskTimeEntry } from '../../types/taskTime';
import type { Timer } from '../../types/timer';

type Params = {
  desktop: boolean;
  saving: boolean;
  setSaving: (value: boolean) => void;
  setError: (error: string | null) => void;
  todayDay: string;
  dayStart: string;
  activeProjectId: string | null;
  tasks: Task[];
  detailTask: Task | null;
  timerCandidates: Task[];
  refreshTasks: (projectId: string) => Promise<void>;
};

export function useTaskTimer({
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
}: Params) {
  const [timer, setTimer] = useState<Timer | null>(null);
  const [headerTimerPickerOpen, setHeaderTimerPickerOpen] = useState(false);
  const [clockMs, setClockMs] = useState(Date.now);
  const [dayTime, setDayTime] = useState<Record<string, number>>({});
  const timerTask = timer ? tasks.find((task) => task.id === timer.taskId) : null;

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
    if (!timer) return;
    setClockMs(Date.now());
    const tick = window.setInterval(() => setClockMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [timer]);

  async function startTimer(id: string) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const previousTaskId = timer?.taskId;
      setTimer(await invoke<Timer>('start_timer', { id, day: todayDay }));
      if (previousTaskId && previousTaskId !== id && activeProjectId) await refreshTasks(activeProjectId);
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
      await invoke<Task | null>('stop_timer', { day: todayDay, dayStartMs: localDayBounds(todayDay, dayStart).startMs });
      setTimer(null);
      if (activeProjectId) await refreshTasks(activeProjectId);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  function headerPlayClick() {
    if (timer) { void stopTimer(); return; }
    if (detailTask && !detailTask.isDone) { setHeaderTimerPickerOpen(false); void startTimer(detailTask.id); return; }
    if (timerCandidates.length === 1) { setHeaderTimerPickerOpen(false); void startTimer(timerCandidates[0].id); return; }
    setHeaderTimerPickerOpen((open) => !open);
  }

  return {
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
  };
}
