import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { localDayBounds, localDayKey, formatDuration } from '../../lib/date';
import type { Task } from '../../types/task';
import { INBOX_PROJECT_ID, type Project } from '../../types/project';
import Icon from '../../components/Icon';
import { Dialog, DialogHeader } from '../../components/Dialog';
import { layoutScheduleItems } from './scheduleLayout';
import { rangeForScheduleDrag } from './scheduleDrag';

type CalendarBlock = { id: string; title: string; day: string | null; weekday: number | null; startMinute: number; endMinute: number; source: string; externalUid: string | null };
type Draft = { mode: 'task' | 'block'; id: string | null; title: string; projectId: string; day: string; weekday: number; weekly: boolean; start: string; end: string };
type SlotDrag = { pointerId: number; day: string; anchorMinute: number; startY: number; moved: boolean; startMinute: number; endMinute: number; column: HTMLElement; selection: HTMLElement };
type EventDrag = {
  pointerId: number;
  capture: HTMLElement;
  mode: 'move' | 'resize';
  kind: 'block' | 'task';
  refId: string;
  title: string;
  duration: number;
  grabOffset: number;
  startX: number;
  startY: number;
  moved: boolean;
  targetKey: string;
  targetWeekday: number;
  startMinute: number;
  endMinute: number;
};
type EventPreview = { key: string; kind: 'block' | 'task'; title: string; startMinute: number; endMinute: number };
type DayEvent = {
  id: string;
  refId: string;
  kind: 'block' | 'task';
  key: string;
  title: string;
  startMinute: number;
  endMinute: number;
  block: CalendarBlock | null;
  task: Task | null;
};
type Props = { todayDay: string; refreshKey: number; projects: Project[]; onOpenTask: (task: Task) => void; onTasksChanged: () => void };
const weekdayNames = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const weekdayFull = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const hourHeight = 70;
const hours = Array.from({ length: 24 }, (_, index) => index);
const pad = (value: number) => String(value).padStart(2, '0');
const timeText = (minute: number) => `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
const timeMinute = (value: string) => { const [hour, minute] = value.split(':').map(Number); return hour * 60 + minute; };
type ViewMode = 'day' | 'week' | 'month';
const monthWeekdays = ['seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.', 'dom.'];

function parseDay(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function shiftDay(value: string, amount: number): string {
  const date = parseDay(value);
  date.setDate(date.getDate() + amount);
  return localDayKey(date);
}

function shiftMonth(value: string, amount: number): string {
  const date = parseDay(value);
  const target = new Date(date.getFullYear(), date.getMonth() + amount, 1, 12);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), lastDay));
  return localDayKey(target);
}

function startOfWeek(value: string): string {
  const date = parseDay(value);
  date.setDate(date.getDate() - (date.getDay() + 6) % 7);
  return localDayKey(date);
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function eventStyle(startMinute: number, endMinute: number, lane: number, lanes: number): CSSProperties {
  const top = startMinute / 60 * hourHeight;
  const height = Math.max(34, (endMinute - startMinute) / 60 * hourHeight);
  if (lanes <= 1) return { top, height, left: 3, right: 3 };
  return {
    top,
    height,
    left: `calc(3px + (100% - 6px) * ${lane} / ${lanes})`,
    width: `calc((100% - 6px) / ${lanes} - 2px)`,
    right: 'auto',
  };
}

export default function ScheduleView({ todayDay, refreshKey, projects, onOpenTask, onTasksChanged }: Props) {
  const calendarToday = localDayKey(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = localStorage.getItem('forth-schedule-view');
    return saved === 'day' || saved === 'week' || saved === 'month' ? saved : 'week';
  });
  const [cursorDay, setCursorDay] = useState(calendarToday);
  const [blocks, setBlocks] = useState<CalendarBlock[]>([]);
  const [tasksByDay, setTasksByDay] = useState<Record<string, Task[]>>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [eventPreview, setEventPreview] = useState<EventPreview | null>(null);
  const [draggingEventId, setDraggingEventId] = useState<string | null>(null);
  const [selectedTaskEvent, setSelectedTaskEvent] = useState<{ task: Task; dayKey: string; startMinute: number; endMinute: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const loadedWeekRef = useRef('');
  const dragRef = useRef<SlotDrag | null>(null);
  const eventDragRef = useRef<EventDrag | null>(null);
  const suppressClickRef = useRef(false);

  const visibleDays = useMemo(() => {
    if (viewMode === 'month') return [];
    if (viewMode === 'day') {
      const date = parseDay(cursorDay);
      return [{ key: cursorDay, weekday: date.getDay(), label: `${pad(date.getDate())} ${weekdayNames[date.getDay()]}` }];
    }
    const start = startOfWeek(cursorDay);
    return Array.from({ length: 7 }, (_, index) => {
      const key = shiftDay(start, index);
      const date = parseDay(key);
      return { key, weekday: date.getDay(), label: `${pad(date.getDate())} ${weekdayNames[date.getDay()]}` };
    });
  }, [viewMode, cursorDay, todayDay]);

  const monthDays = useMemo(() => {
    if (viewMode !== 'month') return [];
    const base = parseDay(cursorDay);
    const first = new Date(base.getFullYear(), base.getMonth(), 1, 12);
    const month = first.getMonth();
    const leading = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const totalCells = Math.ceil((leading + daysInMonth) / 7) * 7;
    return Array.from({ length: totalCells }, (_, index) => {
      const date = new Date(first);
      date.setDate(1 - leading + index);
      const key = localDayKey(date);
      return { key, weekday: date.getDay(), dayNumber: date.getDate(), inMonth: date.getMonth() === month, isToday: key === calendarToday };
    });
  }, [viewMode, cursorDay, calendarToday]);

  const fetchDays = viewMode === 'month' ? monthDays.map((day) => day.key) : visibleDays.map((day) => day.key);
  const fetchKey = fetchDays.join(',');

  useEffect(() => {
    localStorage.setItem('forth-schedule-view', viewMode);
    cancelScheduleDrag();
    setDraft(null);
    setConfirmRemove(false);
    setError(null);
  }, [viewMode]);

  useEffect(() => {
    let active = true;
    const rangeKey = fetchKey;
    if (loadedWeekRef.current !== rangeKey) setLoading(true);
    Promise.all([
      invoke<CalendarBlock[]>('list_calendar_blocks'),
      ...fetchDays.map((day) => invoke<Task[]>('list_today_tasks', { day, ...localDayBounds(day) })),
    ])
      .then(([items, ...taskGroups]) => {
        if (!active) return;
        loadedWeekRef.current = rangeKey;
        setBlocks(items);
        setTasksByDay(Object.fromEntries(fetchDays.map((day, index) => [day, taskGroups[index].filter((task) => task.dueWithTime !== null)])));
        setError(null);
      })
      .catch((cause: unknown) => { if (active) setError(String(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey, fetchKey]);

  useEffect(() => {
    if (viewMode === 'month' || !scrollRef.current) return;
    const hasToday = visibleDays.some((day) => day.key === calendarToday);
    scrollRef.current.scrollTop = Math.max(0, (hasToday ? new Date().getHours() - 1 : 8) * hourHeight);
  }, [viewMode, cursorDay, calendarToday]);

  function moveRange(direction: -1 | 1) {
    if (viewMode === 'month') setCursorDay(shiftMonth(cursorDay, direction));
    else if (viewMode === 'week') setCursorDay(shiftDay(cursorDay, direction * 7));
    else setCursorDay(shiftDay(cursorDay, direction));
  }

  function isCurrentRange() {
    if (viewMode === 'month') return cursorDay.slice(0, 7) === calendarToday.slice(0, 7);
    if (viewMode === 'week') return startOfWeek(cursorDay) === startOfWeek(calendarToday);
    return cursorDay === calendarToday;
  }

  const anchorDate = parseDay(cursorDay);
  const rangeLabel = viewMode === 'month'
    ? capitalize(anchorDate.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' }))
    : viewMode === 'day'
      ? `${weekdayNames[anchorDate.getDay()]} ${pad(anchorDate.getDate())}/${pad(anchorDate.getMonth() + 1)}`
      : `${visibleDays[0].key.slice(8, 10)}/${visibleDays[0].key.slice(5, 7)} – ${visibleDays[6].key.slice(8, 10)}/${visibleDays[6].key.slice(5, 7)}`;

  function defaultProjectId() {
    return projects.find((project) => project.id === INBOX_PROJECT_ID)?.id ?? projects[0]?.id ?? INBOX_PROJECT_ID;
  }

  function openDraft(day: string, startMinute: number, block?: CalendarBlock, endMinute = Math.min(1439, startMinute + 60)) {
    const weekday = new Date(`${day}T12:00:00`).getDay();
    setConfirmRemove(false);
    setError(null);
    setDraft(block ? {
      mode: 'block', id: block.id, title: block.title, projectId: defaultProjectId(), day: block.day ?? day, weekday: block.weekday ?? weekday,
      weekly: block.weekday !== null, start: timeText(block.startMinute), end: timeText(Math.min(1439, block.endMinute)),
    } : {
      mode: 'task', id: null, title: '', projectId: defaultProjectId(), day, weekday, weekly: false,
      start: timeText(startMinute), end: timeText(endMinute),
    });
  }

  function closeDraft() {
    setDraft(null);
    setConfirmRemove(false);
    setError(null);
  }

  function releaseCapture(pointerId: number, element: HTMLElement | null) {
    if (element?.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
  }

  function cancelSlotDrag() {
    const drag = dragRef.current;
    if (!drag) return;
    drag.selection.hidden = true;
    dragRef.current = null;
    releaseCapture(drag.pointerId, scrollRef.current);
  }

  function cancelEventDrag() {
    const drag = eventDragRef.current;
    if (!drag) return;
    eventDragRef.current = null;
    releaseCapture(drag.pointerId, drag.capture);
    setEventPreview(null);
    setDraggingEventId(null);
  }

  function cancelScheduleDrag() {
    cancelSlotDrag();
    cancelEventDrag();
  }

  useEffect(() => {
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && (dragRef.current || eventDragRef.current)) {
        event.preventDefault();
        cancelScheduleDrag();
      }
    };
    document.addEventListener('keydown', cancelOnEscape);
    return () => { document.removeEventListener('keydown', cancelOnEscape); cancelScheduleDrag(); };
  }, []);

  function startSlotDrag(event: ReactPointerEvent<HTMLButtonElement>, day: string, minute: number) {
    if (event.button !== 0 || dragRef.current || eventDragRef.current) return;
    const column = event.currentTarget.closest<HTMLElement>('.schedule-day-column');
    const selection = column?.querySelector<HTMLElement>('.schedule-drag-selection');
    const scroll = scrollRef.current;
    if (!column || !selection || !scroll) return;
    event.preventDefault();
    scroll.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, day, anchorMinute: minute, startY: event.clientY, moved: false, startMinute: minute, endMinute: Math.min(1439, minute + 60), column, selection };
  }

  function moveSlotDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientY - drag.startY) < 6) return;
    drag.moved = true;
    const scroll = scrollRef.current;
    if (scroll) {
      const bounds = scroll.getBoundingClientRect();
      if (event.clientY < bounds.top + 28) scroll.scrollTop -= 12;
      else if (event.clientY > bounds.bottom - 28) scroll.scrollTop += 12;
    }
    const rawMinute = (event.clientY - drag.column.getBoundingClientRect().top) / hourHeight * 60;
    const range = rangeForScheduleDrag(drag.anchorMinute, rawMinute);
    drag.startMinute = range.startMinute;
    drag.endMinute = range.endMinute;
    drag.selection.hidden = false;
    drag.selection.style.top = `${drag.startMinute / 60 * hourHeight}px`;
    drag.selection.style.height = `${Math.max(1, (drag.endMinute - drag.startMinute) / 60 * hourHeight)}px`;
    drag.selection.textContent = `${timeText(drag.startMinute)}–${timeText(drag.endMinute)}`;
  }

  function finishSlotDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const { day, anchorMinute, moved, startMinute, endMinute } = drag;
    cancelSlotDrag();
    openDraft(day, moved ? startMinute : anchorMinute, undefined, moved ? endMinute : Math.min(1439, anchorMinute + 60));
  }

  function startEventInteraction(event: ReactPointerEvent<HTMLElement>, item: DayEvent, mode: 'move' | 'resize') {
    if (event.button !== 0 || dragRef.current || eventDragRef.current) return;
    if (item.kind === 'block' && item.block?.source !== 'local') return;
    const column = event.currentTarget.closest<HTMLElement>('.schedule-day-column');
    const scroll = scrollRef.current;
    if (!column?.dataset.dayKey || column.dataset.weekday === undefined || !scroll) return;
    if (mode === 'resize') {
      event.stopPropagation();
      event.preventDefault();
    }
    const rect = column.getBoundingClientRect();
    const pointerMinute = (event.clientY - rect.top) / hourHeight * 60;
    const duration = Math.max(1, item.endMinute - item.startMinute);
    const grabOffset = mode === 'move' ? Math.max(0, Math.min(duration - 1, pointerMinute - item.startMinute)) : 0;
    event.currentTarget.setPointerCapture(event.pointerId);
    eventDragRef.current = {
      pointerId: event.pointerId,
      capture: event.currentTarget,
      mode,
      kind: item.kind,
      refId: item.refId,
      title: item.title,
      duration,
      grabOffset,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      targetKey: column.dataset.dayKey,
      targetWeekday: Number(column.dataset.weekday),
      startMinute: item.startMinute,
      endMinute: item.endMinute,
    };
  }

  function moveEventDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = eventDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      setDraggingEventId(`${drag.kind}-${drag.refId}`);
    }
    event.preventDefault();
    const scroll = scrollRef.current;
    if (scroll) {
      const bounds = scroll.getBoundingClientRect();
      if (event.clientY < bounds.top + 28) scroll.scrollTop -= 12;
      else if (event.clientY > bounds.bottom - 28) scroll.scrollTop += 12;
    }
    if (drag.mode === 'resize') {
      const column = scroll?.querySelector<HTMLElement>(`.schedule-day-column[data-day-key="${drag.targetKey}"]`);
      if (!column) return;
      const rect = column.getBoundingClientRect();
      const pointerMinute = (event.clientY - rect.top) / hourHeight * 60;
      const snapped = Math.round(pointerMinute / 15) * 15;
      drag.endMinute = Math.max(drag.startMinute + 15, Math.min(1440, snapped));
      setEventPreview({ key: drag.targetKey, kind: drag.kind, title: drag.title, startMinute: drag.startMinute, endMinute: drag.endMinute });
      return;
    }
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const hoveredColumn = element?.closest<HTMLElement>('.schedule-day-column');
    if (hoveredColumn?.dataset.dayKey && hoveredColumn.dataset.weekday !== undefined) {
      drag.targetKey = hoveredColumn.dataset.dayKey;
      drag.targetWeekday = Number(hoveredColumn.dataset.weekday);
    }
    const targetColumn = hoveredColumn ?? scroll?.querySelector<HTMLElement>(`.schedule-day-column[data-day-key="${drag.targetKey}"]`);
    if (!targetColumn) return;
    const rect = targetColumn.getBoundingClientRect();
    const rawMinute = (event.clientY - rect.top) / hourHeight * 60 - drag.grabOffset;
    const snapped = Math.round(rawMinute / 15) * 15;
    const startMinute = Math.max(0, Math.min(1440 - drag.duration, snapped));
    drag.startMinute = startMinute;
    drag.endMinute = startMinute + drag.duration;
    setEventPreview({ key: drag.targetKey, kind: drag.kind, title: drag.title, startMinute: drag.startMinute, endMinute: drag.endMinute });
  }

  async function finishEventDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = eventDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const { mode, kind, refId, moved, targetKey, targetWeekday, startMinute, endMinute } = drag;
    cancelEventDrag();
    if (!moved) return;
    suppressClickRef.current = true;
    window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    setError(null);
    if (kind === 'block') {
      const block = blocks.find((item) => item.id === refId);
      if (!block) return;
      const weekly = block.weekday !== null;
      if (mode === 'move') {
        if (weekly && block.weekday === targetWeekday && block.startMinute === startMinute) return;
        if (!weekly && block.day === targetKey && block.startMinute === startMinute) return;
      } else if (block.startMinute === startMinute && block.endMinute === endMinute) return;
      try {
        const saved = await invoke<CalendarBlock>('save_calendar_block', {
          id: block.id,
          title: block.title,
          day: weekly ? null : targetKey,
          weekday: weekly ? targetWeekday : null,
          startMinute,
          endMinute,
        });
        setBlocks((current) => current.map((item) => item.id === saved.id ? saved : item));
      } catch (cause) {
        setError(String(cause));
      }
      return;
    }
    const task = Object.values(tasksByDay).flat().find((item) => item.id === refId);
    if (!task) return;
    try {
      if (mode === 'move') {
        const [year, month, day] = targetKey.split('-').map(Number);
        const dueWithTime = new Date(year, month - 1, day, 0, 0, 0, 0).getTime() + startMinute * 60_000;
        const updated = await invoke<Task>('set_task_due_with_time', { id: task.id, dueWithTime });
        setTasksByDay((current) => {
          const next: Record<string, Task[]> = {};
          for (const [key, list] of Object.entries(current)) next[key] = list.filter((item) => item.id !== updated.id);
          next[targetKey] = [...(next[targetKey] ?? []), updated];
          return next;
        });
      } else {
        const updated = await invoke<Task>('set_time_estimate', { id: task.id, timeEstimate: (endMinute - startMinute) * 60_000 });
        setTasksByDay((current) => Object.fromEntries(Object.entries(current).map(([key, list]) => [key, list.map((item) => item.id === updated.id ? updated : item)])));
      }
    } catch (cause) {
      setError(String(cause));
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current) moveSlotDrag(event);
    else if (eventDragRef.current) moveEventDrag(event);
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current) finishSlotDrag(event);
    else if (eventDragRef.current) void finishEventDrag(event);
  }

  function handlePointerCancel() {
    if (dragRef.current) cancelSlotDrag();
    if (eventDragRef.current) cancelEventDrag();
  }

  function handleEventClick(item: DayEvent) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (item.kind === 'task' && item.task) {
      setSelectedTaskEvent({ task: item.task, dayKey: item.key, startMinute: item.startMinute, endMinute: item.endMinute });
    } else if (item.block) {
      if (item.block.source !== 'local') {
        setError('Este bloco vem de uma fonte externa e não pode ser editado aqui.');
        return;
      }
      openDraft(item.key, item.block.startMinute, item.block);
    }
  }

  function dayEvents(key: string, weekday: number): DayEvent[] {
    const events: DayEvent[] = [];
    for (const block of blocks) {
      if (block.day !== key && block.weekday !== weekday) continue;
      events.push({
        id: `block-${block.id}`,
        refId: block.id,
        kind: 'block',
        key,
        title: block.title,
        startMinute: block.startMinute,
        endMinute: Math.min(1440, block.endMinute),
        block,
        task: null,
      });
    }
    for (const task of tasksByDay[key] ?? []) {
      if (task.dueWithTime === null) continue;
      const date = new Date(task.dueWithTime);
      const startMinute = date.getHours() * 60 + date.getMinutes();
      const duration = task.timeEstimate !== null && task.timeEstimate > 0 ? Math.max(15, Math.round(task.timeEstimate / 60_000)) : 45;
      events.push({
        id: `task-${task.id}`,
        refId: task.id,
        kind: 'task',
        key,
        title: task.title,
        startMinute,
        endMinute: Math.max(startMinute + 1, Math.min(1440, startMinute + duration)),
        block: null,
        task,
      });
    }
    return layoutScheduleItems(events);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving) return;
    const startMinute = timeMinute(draft.start);
    const endMinute = timeMinute(draft.end);
    if (!draft.title.trim() || !draft.day || !Number.isInteger(startMinute) || !Number.isInteger(endMinute) || endMinute <= startMinute) {
      setError('Indica um título e um intervalo em que a hora de fim seja posterior à de início.');
      return;
    }
    if (draft.mode === 'task' && !draft.projectId) {
      setError('Escolhe um projeto para a tarefa.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (draft.mode === 'task') {
        const [year, month, day] = draft.day.split('-').map(Number);
        const dueWithTime = new Date(year, month - 1, day, 0, 0, 0, 0).getTime() + startMinute * 60_000;
        const created = await invoke<Task>('create_task', { title: draft.title.trim(), projectId: draft.projectId });
        try {
          await invoke<Task>('set_task_due_with_time', { id: created.id, dueWithTime });
          await invoke<Task>('set_time_estimate', { id: created.id, timeEstimate: (endMinute - startMinute) * 60_000 });
        } catch (cause) {
          onTasksChanged();
          closeDraft();
          setError(`A tarefa foi criada, mas não foi possível agendar: ${String(cause)}`);
          return;
        }
      } else {
        const saved = await invoke<CalendarBlock>('save_calendar_block', {
          id: draft.id, title: draft.title.trim(), day: draft.weekly ? null : draft.day,
          weekday: draft.weekly ? draft.weekday : null, startMinute, endMinute,
        });
        setBlocks((current) => [...current.filter((block) => block.id !== saved.id), saved]);
      }
      onTasksChanged();
      closeDraft();
    } catch (cause) { setError(String(cause)); }
    finally { setSaving(false); }
  }

  async function remove() {
    if (!draft?.id || saving) return;
    setSaving(true);
    setError(null);
    try {
      const deleted = await invoke<boolean>('delete_calendar_block', { id: draft.id });
      if (!deleted) throw new Error('Este bloco não pode ser eliminado.');
      setBlocks((current) => current.filter((block) => block.id !== draft.id));
      onTasksChanged();
      closeDraft();
    } catch (cause) { setError(String(cause)); }
    finally { setSaving(false); }
  }

  return <section className="schedule-view" aria-label="Horário semanal">
    <div className="schedule-toolbar">
      <button type="button" className="schedule-nav-button" onClick={() => moveRange(-1)} aria-label={viewMode === 'day' ? 'Dia anterior' : viewMode === 'week' ? 'Semana anterior' : 'Mês anterior'}><Icon name="chevron_left" /></button>
      <button type="button" className="schedule-today-button" onClick={() => { setCursorDay(calendarToday); setViewMode(viewMode); }} disabled={isCurrentRange()}>Hoje</button>
      <button type="button" className="schedule-nav-button" onClick={() => moveRange(1)} aria-label={viewMode === 'day' ? 'Dia seguinte' : viewMode === 'week' ? 'Semana seguinte' : 'Mês seguinte'}><Icon name="chevron_right" /></button>
      <strong>{rangeLabel}</strong>
      <div className="schedule-view-switch" role="group" aria-label="Vista do horário">
        <button type="button" className={viewMode === 'day' ? 'active' : ''} aria-pressed={viewMode === 'day'} aria-label="Ver por dia" title="Dia" onClick={() => setViewMode('day')}><Icon name="view_day" /></button>
        <button type="button" className={viewMode === 'week' ? 'active' : ''} aria-pressed={viewMode === 'week'} aria-label="Ver por semana" title="Semana" onClick={() => setViewMode('week')}><Icon name="view_week" /></button>
        <button type="button" className={viewMode === 'month' ? 'active' : ''} aria-pressed={viewMode === 'month'} aria-label="Ver por mês" title="Mês" onClick={() => setViewMode('month')}><Icon name="calendar_month" /></button>
      </div>
      <button type="button" className="schedule-add-button" onClick={() => { const now = new Date(); const minute = Math.min(23 * 60 + 30, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30); openDraft(cursorDay, minute); }}><Icon name="add" />Adicionar</button>
    </div>
    {error && !draft && <p className="error" role="alert">{error}</p>}
    {loading && <p className="schedule-loading" role="status"><span className="dialog-spinner" aria-hidden="true" />A carregar horário…</p>}
    {viewMode === 'month' ? (
      <div className="schedule-month" aria-label={`Horário de ${rangeLabel}`}>
        <div className="schedule-month-weekdays" aria-hidden="true">{monthWeekdays.map((name) => <span key={name}>{name}</span>)}</div>
        <div className="schedule-month-grid">
          {monthDays.map((day) => {
            const events = dayEvents(day.key, day.weekday);
            return (
              <button
                type="button"
                key={day.key}
                className={`schedule-month-cell${day.inMonth ? '' : ' outside'}${day.isToday ? ' is-today' : ''}`}
                onClick={() => { setCursorDay(day.key); setViewMode('day'); }}
                aria-label={`${day.dayNumber}, ${events.length} ${events.length === 1 ? 'evento' : 'eventos'} · Abrir dia`}
                title="Abrir dia"
              >
                <span className="schedule-month-daynum">{day.dayNumber}</span>
                <span className="schedule-month-events">
                  {events.slice(0, 3).map((item) => (
                    <span key={item.id} className={`schedule-month-event${item.kind === 'task' ? ' is-task' : ''}${item.task?.isDone ? ' is-done' : ''}`}>
                      <span className="schedule-month-event-time">{timeText(item.startMinute)}</span>
                      <span className="schedule-month-event-title">{item.title}</span>
                    </span>
                  ))}
                  {events.length > 3 && <span className="schedule-month-more">+{events.length - 3} mais</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    ) : (
    <div className={viewMode === 'day' ? 'schedule-scroll schedule-single-day' : 'schedule-scroll'} ref={scrollRef} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerCancel}>
      <div className="schedule-head"><span />{visibleDays.map((day) => <span key={day.key} className={day.key === calendarToday ? 'is-today' : ''}>{day.label}</span>)}</div>
      <div className="schedule-grid" style={{ height: hours.length * hourHeight }}>
        <div className="schedule-hours">{hours.map((hour) => <span key={hour} style={{ top: hour * hourHeight }}>{pad(hour)}:00</span>)}</div>
        {visibleDays.map(({ key, weekday }) => <div key={key} className="schedule-day-column" data-day-key={key} data-weekday={weekday}>
          {hours.map((hour) => <div key={hour} className="schedule-hour-line" style={{ top: hour * hourHeight }} />)}
          {hours.flatMap((hour) => [0, 30].map((minute) => <button key={`${hour}-${minute}`} type="button" tabIndex={-1} className="schedule-slot" style={{ top: (hour + minute / 60) * hourHeight, height: hourHeight / 2 }} aria-label={`Adicionar em ${key} às ${pad(hour)}:${pad(minute)}`} title={`${pad(hour)}:${pad(minute)} · Clica para adicionar ou arrasta para escolher a duração`} onPointerDown={(event) => startSlotDrag(event, key, hour * 60 + minute)}><Icon name="add" /></button>))}
          <div className="schedule-drag-selection" hidden aria-hidden="true" />
          {key === calendarToday && <div className="schedule-now" style={{ top: (new Date().getHours() + new Date().getMinutes() / 60) * hourHeight }} />}
          {dayEvents(key, weekday).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`schedule-event${item.kind === 'task' ? ' task-event' : ''}${item.task?.isDone ? ' is-done' : ''}${draggingEventId === `${item.kind}-${item.refId}` ? ' is-dragging' : ''}`}
              style={eventStyle(item.startMinute, item.endMinute, (item as DayEvent & { lane: number; lanes: number }).lane, (item as DayEvent & { lanes: number }).lanes)}
              onPointerDown={(event) => startEventInteraction(event, item, 'move')}
              onClick={() => handleEventClick(item)}
              title={`${item.title} · ${timeText(item.startMinute)}–${timeText(item.endMinute)} · ${item.kind === 'task' ? 'Clica para ver a tarefa' : 'Clica para editar ou eliminar'} · Arrasta para mover; usa a pega inferior para alterar a duração`}
            >
              <strong>{item.title}</strong>
              <small>{timeText(item.startMinute)}–{timeText(item.endMinute)}{item.kind === 'block' && item.block?.weekday !== null ? ' · semanal' : item.kind === 'task' ? ' · tarefa' : ''}</small>
              <span className="schedule-event-resize-handle" onPointerDown={(event) => startEventInteraction(event, item, 'resize')} onClick={(event) => event.stopPropagation()} title="Arrasta para alterar a duração" aria-hidden="true" />
            </button>
          ))}
          {eventPreview && eventPreview.key === key && (
            <div className={`schedule-event-preview ${eventPreview.kind === 'task' ? 'task-event' : ''}`} style={{ top: eventPreview.startMinute / 60 * hourHeight, height: Math.max(34, (eventPreview.endMinute - eventPreview.startMinute) / 60 * hourHeight) }} aria-hidden="true">
              <strong>{eventPreview.title}</strong><small>{timeText(eventPreview.startMinute)}–{timeText(eventPreview.endMinute)}</small>
            </div>
          )}
        </div>)}
      </div>
    </div>
    )}
    {selectedTaskEvent && (() => {
      const task = selectedTaskEvent.task;
      const projectTitle = projects.find((project) => project.id === task.projectId)?.title ?? 'Caixa de entrada';
      const dayLabel = capitalize(parseDay(selectedTaskEvent.dayKey).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }));
      const durationMs = Math.max(1, selectedTaskEvent.endMinute - selectedTaskEvent.startMinute) * 60_000;
      return (
        <Dialog
          onClose={() => setSelectedTaskEvent(null)}
          className="confirm-dialog schedule-task-dialog dialog-form"
          labelledBy="schedule-task-title"
          describedBy="schedule-task-description"
          initialFocusSelector=".dialog-actions .secondary"
        >
          <DialogHeader
            icon="task_alt"
            title={task.title}
            titleId="schedule-task-title"
            description={projectTitle}
            descriptionId="schedule-task-description"
            onClose={() => setSelectedTaskEvent(null)}
          />
          <div className="schedule-task-summary">
            <div className="schedule-task-summary-item">
              <span className="schedule-task-summary-icon"><Icon name="event" /></span>
              <div><small>Quando</small><strong>{dayLabel} · {timeText(selectedTaskEvent.startMinute)}–{timeText(selectedTaskEvent.endMinute)}</strong></div>
            </div>
            <div className="schedule-task-summary-item">
              <span className="schedule-task-summary-icon"><Icon name="timer" /></span>
              <div><small>Duração</small><strong>{formatDuration(durationMs)}</strong></div>
            </div>
            <div className="schedule-task-summary-item">
              <span className="schedule-task-summary-icon"><Icon name="flag" /></span>
              <div><small>Estado</small><strong>{task.isDone ? 'Concluída' : 'Por concluir'}</strong></div>
            </div>
          </div>
          {task.notes.trim() && (
            <div className="schedule-task-notes">
              <span><Icon name="notes" /></span>
              <p>{task.notes}</p>
            </div>
          )}
          <div className="dialog-actions">
            <button type="button" className="secondary" onClick={() => setSelectedTaskEvent(null)}>Fechar</button>
            <button type="button" className="primary schedule-task-open" onClick={() => { setSelectedTaskEvent(null); onOpenTask(task); }}>
              <Icon name="open_in_new" />Ir para tarefa
            </button>
          </div>
        </Dialog>
      );
    })()}
    {draft && <div className="dialog-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) closeDraft(); }}>
      <form className="confirm-dialog schedule-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="schedule-edit-title" onSubmit={(event) => void save(event)} onKeyDown={(event) => {
        if (event.key !== 'Escape' || saving) return;
        event.preventDefault();
        if (confirmRemove) setConfirmRemove(false);
        else closeDraft();
      }}>
        <div className="schedule-edit-head">
          <span className="schedule-edit-head-icon"><Icon name={draft.id ? 'edit_calendar' : draft.mode === 'task' ? 'task_alt' : 'schedule'} /></span>
          <div>
            <h2 id="schedule-edit-title">{draft.id ? 'Editar bloco' : draft.mode === 'task' ? 'Adicionar tarefa' : 'Adicionar bloco pessoal'}</h2>
            <p>{draft.id ? 'Ajusta o nome, a repetição e o intervalo.' : draft.mode === 'task' ? 'Fica na tua lista e marcada neste horário.' : 'Reserva tempo sem criar uma tarefa.'}</p>
          </div>
          <button type="button" className="schedule-edit-close" disabled={saving} onClick={closeDraft} aria-label="Fechar" title="Fechar"><Icon name="close" /></button>
        </div>
        {!draft.id && <div className="schedule-edit-kind" role="group" aria-label="Tipo de entrada">
          <button type="button" className={draft.mode === 'task' ? 'active' : ''} disabled={saving} aria-pressed={draft.mode === 'task'} onClick={() => setDraft({ ...draft, mode: 'task' })}><Icon name="task_alt" /><span><strong>Tarefa</strong><small>Fica na lista e no horário</small></span></button>
          <button type="button" className={draft.mode === 'block' ? 'active' : ''} disabled={saving} aria-pressed={draft.mode === 'block'} onClick={() => setDraft({ ...draft, mode: 'block' })}><Icon name="schedule" /><span><strong>Bloco pessoal</strong><small>Reserva tempo no horário</small></span></button>
        </div>}
        <label className="schedule-edit-field" htmlFor="schedule-entry-title"><span>Nome</span><input id="schedule-entry-title" autoFocus value={draft.title} maxLength={draft.mode === 'task' ? 500 : 140} disabled={saving} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder={draft.mode === 'task' ? 'Ex.: Preparar apresentação' : 'Ex.: Trabalho, aulas, ginásio'} /></label>
        {draft.mode === 'task' && <label className="schedule-edit-field" htmlFor="schedule-entry-project"><span>Projeto</span><select id="schedule-entry-project" value={draft.projectId} disabled={saving} onChange={(event) => setDraft({ ...draft, projectId: event.target.value })}>{projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label>}
        {draft.mode === 'block' && <div className="schedule-edit-field"><span>Repetição</span><div className="schedule-edit-modes" role="group" aria-label="Repetição"><button type="button" className={!draft.weekly ? 'active' : ''} disabled={saving} aria-pressed={!draft.weekly} onClick={() => setDraft({ ...draft, weekly: false })}>Uma vez</button><button type="button" className={draft.weekly ? 'active' : ''} disabled={saving} aria-pressed={draft.weekly} onClick={() => setDraft({ ...draft, weekly: true })}>Todas as semanas</button></div></div>}
        <div className="schedule-edit-schedule-row">
          {draft.mode === 'block' && draft.weekly ? (
            <label htmlFor="schedule-weekday"><span>Dia da semana</span><select id="schedule-weekday" value={draft.weekday} disabled={saving} onChange={(event) => setDraft({ ...draft, weekday: Number(event.target.value) })}>{weekdayFull.map((name, index) => <option key={name} value={index}>{name}</option>)}</select></label>
          ) : (
            <label htmlFor="schedule-day"><span>Dia</span><input id="schedule-day" type="date" required value={draft.day} disabled={saving} onChange={(event) => setDraft({ ...draft, day: event.target.value })} /></label>
          )}
          <label htmlFor="schedule-start"><span>Início</span><input id="schedule-start" type="time" required value={draft.start} disabled={saving} onChange={(event) => setDraft({ ...draft, start: event.target.value })} /></label>
          <label htmlFor="schedule-end"><span>Fim</span><input id="schedule-end" type="time" required value={draft.end} disabled={saving} onChange={(event) => setDraft({ ...draft, end: event.target.value })} /></label>
        </div>
        {draft.mode === 'task' && !draft.id && <p className="schedule-edit-hint"><Icon name="task_alt" />A duração definida em Início/Fim fica guardada como estimativa da tarefa e podes ajustá-la depois no horário.</p>}
        {draft.id && <p className="schedule-edit-hint"><Icon name="drag_indicator" />Podes mover este bloco arrastando-o no horário e alterar a duração pela pega inferior.</p>}
        {confirmRemove && (
          <div className="schedule-remove-confirm" role="alert">
            <span className="schedule-remove-confirm-icon"><Icon name="warning" /></span>
            <div>
              <strong>Eliminar este bloco?</strong>
              <p>«{draft.title.trim() || 'Bloco sem título'}» será removido do horário. Esta ação não pode ser desfeita.</p>
            </div>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions">
          {confirmRemove ? (
            <>
              <button type="button" className="secondary" autoFocus disabled={saving} onClick={() => setConfirmRemove(false)}>Manter bloco</button>
              <button type="button" className="destructive" disabled={saving} onClick={() => void remove()}>
                <Icon name="delete" />{saving ? 'A eliminar…' : 'Eliminar bloco'}
              </button>
            </>
          ) : (
            <>
              {draft.id && <button type="button" className="schedule-remove-time" disabled={saving} onClick={() => setConfirmRemove(true)}><Icon name="delete_outline" />Eliminar bloco</button>}
              <button type="button" className="secondary" disabled={saving} onClick={closeDraft}>Cancelar</button>
              <button type="submit" className="primary" disabled={saving || !draft.title.trim()}>{saving ? 'A guardar…' : draft.id ? 'Guardar alterações' : draft.mode === 'task' ? 'Criar tarefa' : 'Criar bloco'}</button>
            </>
          )}
        </div>
      </form>
    </div>}
  </section>;
}
