import { useEffect, useRef, useState, type CSSProperties, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Icon from '../../components/Icon';
import { formatDuration, localDayBounds, localDayKey } from '../../lib/date';
import type { Task } from '../../types/task';
import { layoutScheduleItems } from './scheduleLayout';
import { isTaskDrag, readDraggedTask } from './taskDrag';

type CalendarBlock = { id: string; title: string; day: string | null; weekday: number | null; startMinute: number; endMinute: number; source: string; externalUid: string | null };
type DayEvent = {
  id: string;
  refId: string;
  kind: 'block' | 'task';
  title: string;
  startMinute: number;
  endMinute: number;
  block: CalendarBlock | null;
  task: Task | null;
};
type Interaction = {
  pointerId: number;
  capture: HTMLElement;
  mode: 'move' | 'resize';
  kind: 'block' | 'task';
  refId: string;
  title: string;
  duration: number;
  grabOffset: number;
  startY: number;
  moved: boolean;
  startMinute: number;
  endMinute: number;
  block: CalendarBlock | null;
  task: Task | null;
};
type InteractionPreview = { kind: 'block' | 'task'; refId: string; startMinute: number; endMinute: number };
type Props = {
  refreshKey: number;
  onClose: () => void;
  onTasksChanged: () => void;
  onOpenTask: (task: Task) => void;
};

const hourHeight = 56;
const hours = Array.from({ length: 24 }, (_, index) => index);
const pad = (value: number) => String(value).padStart(2, '0');
const timeText = (minute: number) => `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
const snapQuarter = (minute: number) => Math.round(minute / 15) * 15;

function eventStyle(startMinute: number, endMinute: number, lane: number, lanes: number): CSSProperties {
  const top = startMinute / 60 * hourHeight;
  const height = Math.max(26, (endMinute - startMinute) / 60 * hourHeight);
  if (lanes <= 1) return { top, height, left: 2, right: 2 };
  return {
    top,
    height,
    left: `calc(2px + (100% - 4px) * ${lane} / ${lanes})`,
    width: `calc((100% - 4px) / ${lanes} - 2px)`,
    right: 'auto',
  };
}

export default function TodayScheduleSidebar({ refreshKey, onClose, onTasksChanged, onOpenTask }: Props) {
  const [calendarToday] = useState(() => localDayKey(new Date()));
  const [blocks, setBlocks] = useState<CalendarBlock[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [dropMinute, setDropMinute] = useState<number | null>(null);
  const [interactionPreview, setInteractionPreview] = useState<InteractionPreview | null>(null);
  const [nowMs, setNowMs] = useState(Date.now);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const interactionRef = useRef<Interaction | null>(null);
  const suppressClickRef = useRef(false);

  const date = new Date(`${calendarToday}T12:00:00`);
  const weekday = date.toLocaleDateString('pt-PT', { weekday: 'long' });
  const weekdayLabel = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const dateLabel = date.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });
  const todayWeekday = date.getDay();

  function cancelInteraction() {
    const interaction = interactionRef.current;
    if (!interaction) return;
    interactionRef.current = null;
    if (interaction.capture.hasPointerCapture(interaction.pointerId)) interaction.capture.releasePointerCapture(interaction.pointerId);
    setInteractionPreview(null);
  }

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => closeRef.current?.focus());
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (interactionRef.current) cancelInteraction();
      else onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('keydown', onKeyDown);
      cancelInteraction();
      if (previous?.isConnected) previous.focus();
    };
  }, [onClose]);

  useEffect(() => {
    let active = true;
    Promise.all([
      invoke<CalendarBlock[]>('list_calendar_blocks'),
      invoke<Task[]>('list_today_tasks', { day: calendarToday, ...localDayBounds(calendarToday) }),
    ])
      .then(([nextBlocks, nextTasks]) => {
        if (!active) return;
        setBlocks(nextBlocks);
        setTasks(nextTasks.filter((task) => task.dueWithTime !== null));
        setError(null);
      })
      .catch((cause: unknown) => { if (active) setError(String(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [calendarToday, refreshKey]);

  useEffect(() => {
    if (loading || !scrollRef.current) return;
    scrollRef.current.scrollTop = Math.max(0, (new Date().getHours() - 1) * hourHeight);
  }, [loading]);

  function slotAt(event: ReactDragEvent<HTMLDivElement>): number {
    const rect = event.currentTarget.getBoundingClientRect();
    const y = event.clientY - rect.top;
    return Math.max(0, Math.min(23 * 60 + 30, Math.floor(y / (hourHeight / 2)) * 30));
  }

  function handleDragOver(event: ReactDragEvent<HTMLDivElement>) {
    if (!isTaskDrag(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = event.dataTransfer.effectAllowed === 'move' ? 'move' : 'copy';
    const minute = slotAt(event);
    if (dropMinute !== minute) setDropMinute(minute);
  }

  function handleDragLeave(event: ReactDragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropMinute(null);
  }

  async function handleDrop(event: ReactDragEvent<HTMLDivElement>) {
    event.preventDefault();
    const minute = slotAt(event);
    setDropMinute(null);
    const dragged = readDraggedTask(event.dataTransfer);
    if (!dragged || busy) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const [year, month, day] = calendarToday.split('-').map(Number);
      const dueWithTime = new Date(year, month - 1, day, 0, 0, 0, 0).getTime() + minute * 60_000;
      const updated = await invoke<Task>('set_task_due_with_time', { id: dragged.id, dueWithTime });
      setTasks((current) => [...current.filter((task) => task.id !== updated.id), updated]);
      setStatus(`«${updated.title}» marcada para ${timeText(minute)}.`);
      onTasksChanged();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  function startInteraction(event: ReactPointerEvent<HTMLElement>, item: DayEvent, mode: 'move' | 'resize') {
    if (event.button !== 0 || busy || interactionRef.current) return;
    if (item.kind === 'block' && item.block?.source !== 'local') return;
    const column = event.currentTarget.closest<HTMLElement>('.today-schedule-column');
    if (!column) return;
    if (mode === 'resize') {
      event.stopPropagation();
      event.preventDefault();
    }
    const rect = column.getBoundingClientRect();
    const pointerMinute = (event.clientY - rect.top) / hourHeight * 60;
    const duration = Math.max(1, item.endMinute - item.startMinute);
    const grabOffset = mode === 'move' ? Math.max(0, Math.min(duration - 1, pointerMinute - item.startMinute)) : 0;
    event.currentTarget.setPointerCapture(event.pointerId);
    interactionRef.current = {
      pointerId: event.pointerId,
      capture: event.currentTarget,
      mode,
      kind: item.kind,
      refId: item.refId,
      title: item.title,
      duration,
      grabOffset,
      startY: event.clientY,
      moved: false,
      startMinute: item.startMinute,
      endMinute: item.endMinute,
      block: item.block,
      task: item.task,
    };
    setError(null);
    setStatus(null);
  }

  function moveInteraction(event: ReactPointerEvent<HTMLDivElement>) {
    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    if (!interaction.moved && Math.abs(event.clientY - interaction.startY) < 4) return;
    if (!interaction.moved) interaction.moved = true;
    event.preventDefault();
    const scroll = scrollRef.current;
    if (scroll) {
      const bounds = scroll.getBoundingClientRect();
      if (event.clientY < bounds.top + 28) scroll.scrollTop -= 10;
      else if (event.clientY > bounds.bottom - 28) scroll.scrollTop += 10;
    }
    const column = scroll?.querySelector<HTMLElement>('.today-schedule-column');
    if (!column) return;
    const rect = column.getBoundingClientRect();
    const pointerMinute = (event.clientY - rect.top) / hourHeight * 60;
    if (interaction.mode === 'move') {
      const rawStart = pointerMinute - interaction.grabOffset;
      const startMinute = Math.max(0, Math.min(1440 - interaction.duration, snapQuarter(rawStart)));
      interaction.startMinute = startMinute;
      interaction.endMinute = startMinute + interaction.duration;
    } else {
      const endMinute = Math.max(interaction.startMinute + 15, Math.min(1440, snapQuarter(pointerMinute)));
      interaction.endMinute = endMinute;
    }
    setInteractionPreview({ kind: interaction.kind, refId: interaction.refId, startMinute: interaction.startMinute, endMinute: interaction.endMinute });
  }

  async function finishInteraction(event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) {
    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    const { mode, kind, refId, moved, startMinute, endMinute, block, task, capture } = interaction;
    interactionRef.current = null;
    if (capture.hasPointerCapture(interaction.pointerId)) capture.releasePointerCapture(interaction.pointerId);
    setInteractionPreview(null);
    if (cancelled || !moved) return;
    suppressClickRef.current = true;
    window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      if (kind === 'task' && task) {
        if (mode === 'move') {
          const [year, month, day] = calendarToday.split('-').map(Number);
          const dueWithTime = new Date(year, month - 1, day, 0, 0, 0, 0).getTime() + startMinute * 60_000;
          const updated = await invoke<Task>('set_task_due_with_time', { id: refId, dueWithTime });
          setTasks((current) => current.map((item) => item.id === updated.id ? updated : item));
          setStatus(`«${updated.title}» movida para ${timeText(startMinute)}.`);
        } else {
          const durationMs = (endMinute - startMinute) * 60_000;
          const updated = await invoke<Task>('set_time_estimate', { id: refId, timeEstimate: durationMs });
          setTasks((current) => current.map((item) => item.id === updated.id ? updated : item));
          setStatus(`«${updated.title}»: duração ${formatDuration(durationMs)}.`);
        }
        onTasksChanged();
      } else if (kind === 'block' && block) {
        const saved = await invoke<CalendarBlock>('save_calendar_block', {
          id: block.id,
          title: block.title,
          day: block.weekday !== null ? null : calendarToday,
          weekday: block.weekday,
          startMinute,
          endMinute,
        });
        setBlocks((current) => current.map((item) => item.id === saved.id ? saved : item));
        setStatus(mode === 'move' ? `«${saved.title}» movido para ${timeText(startMinute)}.` : `«${saved.title}»: duração ${formatDuration((endMinute - startMinute) * 60_000)}.`);
        onTasksChanged();
      }
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  function handleTaskClick(item: DayEvent) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (item.task) onOpenTask(item.task);
  }

  const events: DayEvent[] = [];
  for (const block of blocks) {
    if (block.day !== calendarToday && block.weekday !== todayWeekday) continue;
    events.push({
      id: `block-${block.id}`,
      refId: block.id,
      kind: 'block',
      title: block.title,
      startMinute: block.startMinute,
      endMinute: Math.min(1440, block.endMinute),
      block,
      task: null,
    });
  }
  for (const task of tasks) {
    if (task.dueWithTime === null) continue;
    const due = new Date(task.dueWithTime);
    const startMinute = due.getHours() * 60 + due.getMinutes();
    const duration = task.timeEstimate !== null && task.timeEstimate > 0 ? Math.max(15, Math.round(task.timeEstimate / 60_000)) : 45;
    events.push({
      id: `task-${task.id}`,
      refId: task.id,
      kind: 'task',
      title: task.title,
      startMinute,
      endMinute: Math.max(startMinute + 1, Math.min(1440, startMinute + duration)),
      block: null,
      task,
    });
  }
  const displayedEvents = interactionPreview
    ? events.map((item) => item.kind === interactionPreview.kind && item.refId === interactionPreview.refId
      ? { ...item, startMinute: interactionPreview.startMinute, endMinute: interactionPreview.endMinute }
      : item)
    : events;
  const laidOut = layoutScheduleItems(displayedEvents);
  const nowDate = new Date(nowMs);
  const nowMinute = nowDate.getHours() * 60 + nowDate.getMinutes();

  return (
    <aside id="today-schedule-sidebar" className="today-schedule-sidebar" aria-label="Horário de hoje">
      <header className="today-schedule-head">
        <div>
          <span className="today-schedule-eyebrow">Horário de hoje</span>
          <h2>{weekdayLabel}</h2>
          <p>{dateLabel}</p>
        </div>
        <button ref={closeRef} type="button" className="today-schedule-close" onClick={onClose} aria-label="Fechar horário de hoje" title="Fechar"><Icon name="close" /></button>
      </header>
      <p className="today-schedule-hint"><Icon name="drag_indicator" />Arrasta uma tarefa de qualquer lista para um horário, ou move e estica os eventos já agendados.</p>
      {error && <p className="today-schedule-error" role="alert">{error}</p>}
      {status && <p className="today-schedule-status" role="status">{status}</p>}
      <div className="today-schedule-scroll" ref={scrollRef}>
        {loading ? <p className="today-schedule-loading" role="status"><span className="dialog-spinner" aria-hidden="true" />A carregar horário…</p> : (
          <div className="today-schedule-grid" style={{ height: 24 * hourHeight }}>
            <div className="today-schedule-hours">
              {hours.map((hour) => <span key={hour} style={{ top: hour * hourHeight }}>{pad(hour)}:00</span>)}
            </div>
            <div
              className="today-schedule-column"
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={(event) => void handleDrop(event)}
              onPointerMove={moveInteraction}
              onPointerUp={(event) => void finishInteraction(event, false)}
              onPointerCancel={(event) => void finishInteraction(event, true)}
            >
              {hours.map((hour) => (
                <div key={hour}>
                  <div className="today-schedule-hour-line" style={{ top: hour * hourHeight }} />
                  <div className="today-schedule-half-line" style={{ top: (hour + 0.5) * hourHeight }} />
                </div>
              ))}
              {calendarToday === localDayKey(nowDate) && <div className="today-schedule-now" style={{ top: nowMinute / 60 * hourHeight }} />}
              {dropMinute !== null && (
                <div className="today-schedule-drop-marker" style={{ top: dropMinute / 60 * hourHeight, height: hourHeight / 2 }} aria-hidden="true">
                  <span>{timeText(dropMinute)}</span>
                </div>
              )}
              {laidOut.map((item) => {
                const style = eventStyle(item.startMinute, item.endMinute, item.lane, item.lanes);
                const label = `${item.title} · ${timeText(item.startMinute)}–${timeText(item.endMinute)}`;
                const interacting = interactionPreview?.kind === item.kind && interactionPreview.refId === item.refId;
                const resizeHandle = (
                  <span
                    className="today-schedule-resize-handle"
                    onPointerDown={(event) => startInteraction(event, item, 'resize')}
                    onClick={(event) => event.stopPropagation()}
                    title="Arrasta para alterar a duração"
                    aria-hidden="true"
                  />
                );
                if (item.kind === 'task' && item.task) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`today-schedule-event is-task${item.task.isDone ? ' is-done' : ''}${interacting ? ' is-interacting' : ''}`}
                      style={style}
                      onPointerDown={(event) => startInteraction(event, item, 'move')}
                      onClick={() => handleTaskClick(item)}
                      title={`${label} · Tarefa · Arrasta para mover`}
                    >
                      <strong>{item.title}</strong>
                      <small>{timeText(item.startMinute)}–{timeText(item.endMinute)} · tarefa</small>
                      {resizeHandle}
                    </button>
                  );
                }
                const draggable = item.block?.source === 'local';
                return (
                  <div
                    key={item.id}
                    className={`today-schedule-event is-block${interacting ? ' is-interacting' : ''}${draggable ? '' : ' is-fixed'}`}
                    style={style}
                    onPointerDown={draggable ? (event) => startInteraction(event, item, 'move') : undefined}
                    title={`${label}${item.block?.weekday !== null ? ' · semanal' : ''}${draggable ? ' · Arrasta para mover' : ''}`}
                  >
                    <strong>{item.title}</strong>
                    <small>{timeText(item.startMinute)}–{timeText(item.endMinute)}{item.block?.weekday !== null ? ' · semanal' : ''}</small>
                    {draggable && resizeHandle}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
