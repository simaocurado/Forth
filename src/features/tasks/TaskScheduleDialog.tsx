import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../../components/Icon';
import { Dialog } from '../../components/Dialog';
import { localDateTimeInput } from '../../lib/date';
import type { Task } from '../../types/task';

type BaseProps = {
  task: Task;
  todayDay: string;
  onClose: () => void;
};
type Props = BaseProps & (
  { mode?: 'schedule'; onSetDueDay: (id: string, day: string | null) => Promise<void>; onSetDueWithTime: (id: string, timestamp: number | null) => Promise<void>; onRequestRepeat: (task: Task) => void }
  | { mode: 'deadline'; deadlineDay: string | null; onSetDeadline: (day: string | null) => Promise<void> }
);

const monthNames = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'];
const weekDays = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

function dayString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function offsetDay(day: string, days: number, months = 0): string {
  const date = new Date(`${day}T12:00:00`);
  if (months) {
    const target = new Date(date.getFullYear(), date.getMonth() + months, 1, 12);
    date.setFullYear(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()));
  }
  date.setDate(date.getDate() + days);
  return dayString(date);
}

export default function TaskScheduleDialog(props: Props) {
  const { task, todayDay, onClose } = props;
  const isDeadline = props.mode === 'deadline';
  const initialDay = isDeadline ? props.deadlineDay ?? todayDay : task.dueDay ?? (task.dueWithTime === null ? todayDay : localDateTimeInput(task.dueWithTime).slice(0, 10));
  const [selectedDay, setSelectedDay] = useState(initialDay);
  const [month, setMonth] = useState(() => new Date(`${initialDay.slice(0, 7)}-01T12:00:00`));
  const [time, setTime] = useState(!isDeadline && task.dueWithTime !== null ? localDateTimeInput(task.dueWithTime).slice(11, 16) : '');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const leading = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array<null>(leading).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || working) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', closeOnEscape, true);
    return () => window.removeEventListener('keydown', closeOnEscape, true);
  }, [onClose, working]);

  function choose(day: string) {
    setSelectedDay(day);
    setMonth(new Date(`${day.slice(0, 7)}-01T12:00:00`));
  }

  async function save(day: string | null) {
    setWorking(true);
    setError(null);
    try {
      if (props.mode === 'deadline') await props.onSetDeadline(day);
      else if (day && time) await props.onSetDueWithTime(task.id, new Date(`${day}T${time}:00`).getTime());
      else await props.onSetDueDay(task.id, day);
      onClose();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setWorking(false);
    }
  }

  return createPortal(
    <Dialog
      onClose={onClose}
      busy={working}
      className="task-schedule-dialog"
      backdropClassName="task-schedule-backdrop"
      labelledBy="task-schedule-title"
      describedBy="task-schedule-subtitle"
      initialFocusSelector=".task-schedule-days button.selected, .task-schedule-shortcuts button.selected"
    >
      <header className="task-schedule-head">
        <span className="task-schedule-head-icon"><Icon name={isDeadline ? 'flag' : 'event'} /></span>
        <div className="task-schedule-head-text">
          <h2 id="task-schedule-title">{isDeadline ? 'Definir prazo' : 'Agendar tarefa'}</h2>
          <p id="task-schedule-subtitle">{task.title}</p>
        </div>
        <button type="button" className="task-schedule-close" disabled={working} onClick={onClose} aria-label="Fechar" title="Fechar"><Icon name="close" /></button>
      </header>
      <div className="task-schedule-shortcuts">
        {[
          { label: 'Hoje', icon: 'wb_sunny', day: todayDay },
          { label: 'Amanhã', icon: 'wb_twilight', day: offsetDay(todayDay, 1) },
          { label: 'Próxima semana', icon: 'next_week', day: offsetDay(todayDay, 7) },
          { label: 'Próximo mês', icon: 'nights_stay', day: offsetDay(todayDay, 0, 1) },
        ].map((choice) => <button key={choice.label} type="button" className={selectedDay === choice.day ? 'selected' : ''} disabled={working} onClick={() => choose(choice.day)}><Icon name={choice.icon} /><span>{choice.label}</span></button>)}
      </div>
      <div className="task-schedule-month"><strong>{monthNames[month.getMonth()]} DE {month.getFullYear()}</strong><div><button type="button" disabled={working} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1, 12))} aria-label="Mês anterior"><Icon name="chevron_left" /></button><button type="button" disabled={working} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1, 12))} aria-label="Mês seguinte"><Icon name="chevron_right" /></button></div></div>
      <div className="task-schedule-weekdays" aria-hidden="true">{weekDays.map((name, index) => <span key={index}>{name}</span>)}</div>
      <div className="task-schedule-days">{cells.map((day, index) => day === null ? <span key={`empty-${index}`} /> : <button key={day} type="button" disabled={working} className={selectedDay === dayString(new Date(month.getFullYear(), month.getMonth(), day, 12)) ? 'selected' : ''} aria-label={new Date(month.getFullYear(), month.getMonth(), day, 12).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' })} onClick={() => choose(dayString(new Date(month.getFullYear(), month.getMonth(), day, 12)))}>{day}</button>)}</div>
      {!isDeadline && <div className="task-schedule-bottom"><label><Icon name="schedule" /><span>Hora <input type="time" value={time} disabled={working} onChange={(event) => setTime(event.target.value)} /></span></label><button type="button" disabled={working || !!task.parentId} onClick={() => { onClose(); props.onRequestRepeat(task); }}><Icon name="repeat" /> Repetir</button></div>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="task-schedule-footer">
        <button type="button" className="task-schedule-cancel" disabled={working} onClick={onClose}>Cancelar</button>
        <button type="button" className="task-schedule-clear" disabled={working} onClick={() => void save(null)}><Icon name="event_busy" /> {isDeadline ? 'Remover prazo' : 'Remover data'}</button>
        <button type="button" className="task-schedule-confirm" disabled={working} onClick={() => void save(selectedDay)}><Icon name={isDeadline ? 'flag' : 'event'} /> {working ? 'A guardar…' : isDeadline ? 'Definir prazo' : 'Agendar'}</button>
      </div>
    </Dialog>,
    document.body,
  );
}
