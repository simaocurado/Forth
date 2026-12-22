import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { formatDuration, localDayBounds, localDayKey } from '../../lib/date';
import type { Task } from '../../types/task';
import type { WorklogEntry } from '../../types/worklog';

type DayReview = { day: string; impact: number | null; energy: number | null; reflection: string; nextDayCapacityMin: number | null; finishedAt: number };
type ArchivedTask = { task: Task; archivedDay: string };
type Props = { day: string; dayStart: string; onClose: () => void; onSaved: () => Promise<void> };

export default function FinishDayDialog({ day, dayStart, onClose, onSaved }: Props) {
  const [selectedDay, setSelectedDay] = useState(day);
  const [step, setStep] = useState(0);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [worklog, setWorklog] = useState<WorklogEntry[]>([]);
  const [archived, setArchived] = useState<ArchivedTask[]>([]);
  const [impact, setImpact] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [reflection, setReflection] = useState('');
  const [capacity, setCapacity] = useState(480);
  const [nextTask, setNextTask] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextDay = useMemo(() => { const [y, m, d] = selectedDay.split('-').map(Number); return localDayKey(new Date(y, m - 1, d + 1)); }, [selectedDay]);
  useEffect(() => {
    let active = true;
    Promise.all([invoke<Task[]>('list_today_tasks', { day: selectedDay, ...localDayBounds(selectedDay, dayStart) }), invoke<WorklogEntry[]>('list_worklog', { day: selectedDay }), invoke<DayReview | null>('get_day_review', { day: selectedDay }), invoke<ArchivedTask[]>('list_archived_tasks', { day: selectedDay })])
      .then(([nextTasks, nextWorklog, saved, nextArchived]) => { if (active) { setTasks(nextTasks); setWorklog(nextWorklog); setArchived(nextArchived); setImpact(saved?.impact ?? null); setEnergy(saved?.energy ?? null); setReflection(saved?.reflection ?? ''); setCapacity(saved?.nextDayCapacityMin ?? 480); } })
      .catch((cause) => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [selectedDay, dayStart]);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      await invoke<DayReview>('finish_day', { day: selectedDay, ...localDayBounds(selectedDay, dayStart), impact, energy, reflection, nextDayCapacityMin: capacity, nextTaskTitle: nextTask.trim() || null });
      await onSaved(); onClose();
    } catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  }
  async function restore(id: string) {
    setBusy(true); setError(null);
    try { await invoke('restore_archived_task', { id }); const [nextArchived, nextTasks] = await Promise.all([invoke<ArchivedTask[]>('list_archived_tasks', { day: selectedDay }), invoke<Task[]>('list_today_tasks', { day: selectedDay, ...localDayBounds(selectedDay, dayStart) })]); setArchived(nextArchived); setTasks(nextTasks); await onSaved(); }
    catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  }
  const total = worklog.reduce((sum, item) => sum + item.ms, 0);
  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}><form className="finish-day-dialog" role="dialog" aria-modal="true" aria-label="Rever o dia" onSubmit={(event) => void save(event)} onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onClose(); }}>
    <header><h2>Revisão do dia <input type="date" aria-label="Dia a rever" value={selectedDay} max={day} onChange={(event) => { if (event.target.value) { setSelectedDay(event.target.value); setNextTask(''); } }} /></h2><button type="button" onClick={onClose} aria-label="Fechar">×</button></header>
    <nav aria-label="Etapas da revisão">{['1. Revisão', '2. Avaliar', '3. Plano'].map((label, index) => <button key={label} type="button" className={step === index ? 'active' : ''} onClick={() => setStep(index)}>{label}</button>)}</nav>
    {error && <p className="error" role="alert">{error}</p>}
    {step === 0 && <div className="finish-day-body"><p><strong>{tasks.filter((task) => task.isDone).length + archived.filter(({ task }) => task.isDone).length}</strong> tarefas concluídas · <strong>{formatDuration(total)}</strong> registadas</p><ul>{worklog.map((entry) => <li key={entry.taskId}>{entry.projectTitle} · {entry.title} <span>{formatDuration(entry.ms)}</span></li>)}</ul>{worklog.length === 0 && <p>Sem tempo registado neste dia.</p>}{archived.length > 0 && <><h3>Arquivadas neste dia</h3><ul>{archived.map(({ task }) => <li key={task.id}>{task.title} <button type="button" disabled={busy} onClick={() => void restore(task.id)}>Restaurar</button></li>)}</ul></>}</div>}
    {step === 1 && <div className="finish-day-body"><label>Impacto do trabalho<select value={impact ?? ''} onChange={(event) => setImpact(event.target.value ? Number(event.target.value) : null)}><option value="">Sem avaliação</option>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}/5</option>)}</select></label><label>Nível de energia<select value={energy ?? ''} onChange={(event) => setEnergy(event.target.value ? Number(event.target.value) : null)}><option value="">Sem avaliação</option>{[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}/5</option>)}</select></label><label>Reflexão<textarea rows={5} maxLength={10000} value={reflection} onChange={(event) => setReflection(event.target.value)} /></label></div>}
    {step === 2 && <div className="finish-day-body"><label>Disponibilidade para {nextDay} (minutos)<input type="number" min="0" max="1440" value={capacity} onChange={(event) => setCapacity(Number(event.target.value))} /></label><label>Nova tarefa para amanhã<input value={nextTask} maxLength={500} onChange={(event) => setNextTask(event.target.value)} placeholder="Opcional" /></label></div>}
    <footer><button type="button" onClick={() => step === 0 ? onClose() : setStep(step - 1)}>{step === 0 ? 'Cancelar' : 'Voltar'}</button>{step < 2 ? <button type="button" onClick={() => setStep(step + 1)}>Continuar</button> : <button type="submit" disabled={busy}>Encerrar o dia</button>}</footer>
  </form></div>;
}
