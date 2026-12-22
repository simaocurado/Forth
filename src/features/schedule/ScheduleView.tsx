import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { localDayKey } from '../../lib/date';
import Icon from '../../components/Icon';
import { rangeForScheduleDrag } from './scheduleDrag';

type CalendarBlock = { id: string; title: string; day: string | null; weekday: number | null; startMinute: number; endMinute: number; source: string; externalUid: string | null };
type Draft = { id: string | null; title: string; day: string; weekday: number; weekly: boolean; start: string; end: string };
type SlotDrag = { pointerId: number; day: string; anchorMinute: number; startY: number; moved: boolean; startMinute: number; endMinute: number; column: HTMLElement; selection: HTMLElement };
type Props = { todayDay: string; refreshKey: number };
const weekdayNames = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const weekdayFull = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const hourHeight = 70;
const hours = Array.from({ length: 24 }, (_, index) => index);
const pad = (value: number) => String(value).padStart(2, '0');
const timeText = (minute: number) => `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
const timeMinute = (value: string) => { const [hour, minute] = value.split(':').map(Number); return hour * 60 + minute; };

export default function ScheduleView({ todayDay, refreshKey }: Props) {
  const [offset, setOffset] = useState(0);
  const [blocks, setBlocks] = useState<CalendarBlock[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<SlotDrag | null>(null);
  const calendarToday = localDayKey(new Date());
  const visibleDays = useMemo(() => {
    const [year, month, day] = calendarToday.split('-').map(Number);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(year, month - 1, day + offset * 7 + index);
      return { key: localDayKey(date), weekday: date.getDay(), label: `${pad(date.getDate())} ${weekdayNames[date.getDay()]}` };
    });
  }, [calendarToday, offset, todayDay]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    invoke<CalendarBlock[]>('list_calendar_blocks')
      .then((items) => { if (active) { setBlocks(items); setError(null); } })
      .catch((cause: unknown) => { if (active) setError(String(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => {
    if (offset === 0 && scrollRef.current) scrollRef.current.scrollTop = Math.max(0, (new Date().getHours() - 2) * hourHeight);
  }, [offset]);

  function openDraft(day: string, startMinute: number, block?: CalendarBlock, endMinute = Math.min(1439, startMinute + 60)) {
    const weekday = new Date(`${day}T12:00:00`).getDay();
    setError(null);
    setDraft(block ? {
      id: block.id, title: block.title, day: block.day ?? day, weekday: block.weekday ?? weekday,
      weekly: block.weekday !== null, start: timeText(block.startMinute), end: timeText(Math.min(1439, block.endMinute)),
    } : {
      id: null, title: '', day, weekday, weekly: false,
      start: timeText(startMinute), end: timeText(endMinute),
    });
  }

  function cancelSlotDrag() {
    const drag = dragRef.current;
    if (!drag) return;
    drag.selection.hidden = true;
    dragRef.current = null;
    const scroll = scrollRef.current;
    if (scroll?.hasPointerCapture(drag.pointerId)) scroll.releasePointerCapture(drag.pointerId);
  }

  useEffect(() => {
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dragRef.current) {
        event.preventDefault();
        cancelSlotDrag();
      }
    };
    document.addEventListener('keydown', cancelOnEscape);
    return () => { document.removeEventListener('keydown', cancelOnEscape); cancelSlotDrag(); };
  }, []);

  function startSlotDrag(event: ReactPointerEvent<HTMLButtonElement>, day: string, minute: number) {
    if (event.button !== 0 || dragRef.current) return;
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

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving) return;
    const startMinute = timeMinute(draft.start);
    const endMinute = timeMinute(draft.end);
    if (!draft.title.trim() || !draft.day || !Number.isInteger(startMinute) || !Number.isInteger(endMinute) || endMinute <= startMinute) {
      setError('Indica um título e um intervalo em que a hora de fim seja posterior à de início.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await invoke<CalendarBlock>('save_calendar_block', {
        id: draft.id, title: draft.title.trim(), day: draft.weekly ? null : draft.day,
        weekday: draft.weekly ? draft.weekday : null, startMinute, endMinute,
      });
      setBlocks((current) => [...current.filter((block) => block.id !== saved.id), saved]);
      setDraft(null);
    } catch (cause) { setError(String(cause)); }
    finally { setSaving(false); }
  }

  async function remove() {
    if (!draft?.id || saving || !window.confirm('Eliminar este bloco do horário?')) return;
    setSaving(true);
    setError(null);
    try {
      const deleted = await invoke<boolean>('delete_calendar_block', { id: draft.id });
      if (!deleted) throw new Error('Este bloco não pode ser eliminado.');
      setBlocks((current) => current.filter((block) => block.id !== draft.id));
      setDraft(null);
    } catch (cause) { setError(String(cause)); }
    finally { setSaving(false); }
  }

  return <section className="schedule-view" aria-label="Horário semanal">
    <div className="schedule-toolbar">
      <button type="button" className="schedule-nav-button" onClick={() => setOffset((value) => value - 1)} aria-label="Semana anterior"><Icon name="chevron_left" /></button>
      <button type="button" className="schedule-today-button" onClick={() => setOffset(0)} disabled={offset === 0}>Hoje</button>
      <button type="button" className="schedule-nav-button" onClick={() => setOffset((value) => value + 1)} aria-label="Semana seguinte"><Icon name="chevron_right" /></button>
      <strong>{visibleDays[0].key.slice(5).replace('-', '/')} – {visibleDays[6].key.slice(5).replace('-', '/')}</strong>
      <button type="button" className="schedule-add-button" onClick={() => openDraft(calendarToday, Math.min(23, new Date().getHours()) * 60)}><Icon name="add" />Novo bloco</button>
    </div>
    {error && !draft && <p className="error" role="alert">{error}</p>}
    {loading && <p className="schedule-loading" role="status">A carregar horário…</p>}
    <div className="schedule-scroll" ref={scrollRef} onPointerMove={moveSlotDrag} onPointerUp={finishSlotDrag} onPointerCancel={cancelSlotDrag}>
      <div className="schedule-head"><span />{visibleDays.map((day) => <span key={day.key} className={day.key === calendarToday ? 'is-today' : ''}>{day.label}</span>)}</div>
      <div className="schedule-grid" style={{ height: hours.length * hourHeight }}>
        <div className="schedule-hours">{hours.map((hour) => <span key={hour} style={{ top: hour * hourHeight }}>{pad(hour)}:00</span>)}</div>
        {visibleDays.map(({ key, weekday }) => <div key={key} className="schedule-day-column">
          {hours.map((hour) => <div key={hour} className="schedule-hour-line" style={{ top: hour * hourHeight }} />)}
          {hours.flatMap((hour) => [0, 30].map((minute) => <button key={`${hour}-${minute}`} type="button" tabIndex={-1} className="schedule-slot" style={{ top: (hour + minute / 60) * hourHeight, height: hourHeight / 2 }} aria-label={`Novo bloco em ${key} às ${pad(hour)}:${pad(minute)}`} title={`${pad(hour)}:${pad(minute)} · Arrasta para escolher a duração`} onPointerDown={(event) => startSlotDrag(event, key, hour * 60 + minute)}><Icon name="add" /></button>))}
          <div className="schedule-drag-selection" hidden aria-hidden="true" />
          {key === calendarToday && <div className="schedule-now" style={{ top: (new Date().getHours() + new Date().getMinutes() / 60) * hourHeight }} />}
          {blocks.filter((block) => block.day === key || block.weekday === weekday).map((block) => <button key={block.id} type="button" className="schedule-event" style={{ top: block.startMinute / 60 * hourHeight, height: (block.endMinute - block.startMinute) / 60 * hourHeight }} onClick={() => openDraft(key, block.startMinute, block)} title={`${block.title} · ${timeText(block.startMinute)}–${timeText(block.endMinute)}`}><strong>{block.title}</strong><small>{timeText(block.startMinute)}–{timeText(block.endMinute)}{block.weekday !== null ? ' · semanal' : ''}</small></button>)}
        </div>)}
      </div>
    </div>
    {draft && <div className="dialog-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) setDraft(null); }}>
      <form className="confirm-dialog schedule-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="schedule-edit-title" onSubmit={(event) => void save(event)} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setDraft(null); }}>
        <h2 id="schedule-edit-title">{draft.id ? 'Editar bloco' : 'Novo bloco no horário'}</h2>
        <p className="dialog-intro">Reserva tempo para trabalho, aulas ou compromissos pessoais.</p>
        <label htmlFor="schedule-block-title">Nome</label><input id="schedule-block-title" autoFocus value={draft.title} maxLength={140} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="Ex.: Trabalho, aulas, ginásio" />
        <div className="schedule-edit-modes" role="group" aria-label="Repetição"><button type="button" className={!draft.weekly ? 'active' : ''} aria-pressed={!draft.weekly} onClick={() => setDraft({ ...draft, weekly: false })}>Uma vez</button><button type="button" className={draft.weekly ? 'active' : ''} aria-pressed={draft.weekly} onClick={() => setDraft({ ...draft, weekly: true })}>Todas as semanas</button></div>
        {draft.weekly ? <><label htmlFor="schedule-weekday">Dia da semana</label><select id="schedule-weekday" value={draft.weekday} onChange={(event) => setDraft({ ...draft, weekday: Number(event.target.value) })}>{weekdayFull.map((name, index) => <option key={name} value={index}>{name}</option>)}</select></> : <><label htmlFor="schedule-day">Dia</label><input id="schedule-day" type="date" required value={draft.day} onChange={(event) => setDraft({ ...draft, day: event.target.value })} /></>}
        <div className="schedule-edit-date-time"><label htmlFor="schedule-start">Início<input id="schedule-start" type="time" required value={draft.start} onChange={(event) => setDraft({ ...draft, start: event.target.value })} /></label><label htmlFor="schedule-end">Fim<input id="schedule-end" type="time" required value={draft.end} onChange={(event) => setDraft({ ...draft, end: event.target.value })} /></label></div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions">{draft.id && <button type="button" className="schedule-remove-time" disabled={saving} onClick={() => void remove()}>Eliminar bloco</button>}<button type="button" className="secondary" disabled={saving} onClick={() => setDraft(null)}>Cancelar</button><button type="submit" className="primary" disabled={saving || !draft.title.trim()}>{saving ? 'A guardar…' : draft.id ? 'Guardar alterações' : 'Criar bloco'}</button></div>
      </form>
    </div>}
  </section>;
}
