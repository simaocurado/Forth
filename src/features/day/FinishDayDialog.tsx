import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Icon from '../../components/Icon';
import { formatDuration, localDayBounds, localDayKey } from '../../lib/date';
import type { Task } from '../../types/task';
import type { WorklogEntry } from '../../types/worklog';

type DayReview = { day: string; impact: number | null; energy: number | null; reflection: string; nextDayCapacityMin: number | null; finishedAt: number };
type ArchivedTask = { task: Task; archivedDay: string };
type Props = { day: string; dayStart: string; onClose: () => void; onSaved: () => Promise<void> };

const STEPS = [
  { label: 'Revisão', short: 'Rever o que foi feito hoje' },
  { label: 'Avaliar', short: 'Avaliar o dia e escrever uma reflexão' },
  { label: 'Plano', short: 'Preparar o próximo dia' },
];

const CAPACITY_PRESETS = [
  { minutes: 240, label: '4h' },
  { minutes: 360, label: '6h' },
  { minutes: 480, label: '8h' },
  { minutes: 600, label: '10h' },
];

function shortDay(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit' });
}

function dayLabel(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
}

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLFormElement>(null);
  const nextDay = useMemo(() => { const [y, m, d] = selectedDay.split('-').map(Number); return localDayKey(new Date(y, m - 1, d + 1)); }, [selectedDay]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLButtonElement>('.finish-day-close')?.focus());
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      invoke<Task[]>('list_today_tasks', { day: selectedDay, ...localDayBounds(selectedDay, dayStart) }),
      invoke<WorklogEntry[]>('list_worklog', { day: selectedDay }),
      invoke<DayReview | null>('get_day_review', { day: selectedDay }),
      invoke<ArchivedTask[]>('list_archived_tasks', { day: selectedDay }),
    ])
      .then(([nextTasks, nextWorklog, saved, nextArchived]) => {
        if (!active) return;
        setTasks(nextTasks);
        setWorklog(nextWorklog);
        setArchived(nextArchived);
        setImpact(saved?.impact ?? null);
        setEnergy(saved?.energy ?? null);
        setReflection(saved?.reflection ?? '');
        setCapacity(saved?.nextDayCapacityMin ?? 480);
      })
      .catch((cause) => { if (active) setError(String(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selectedDay, dayStart]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || loading) return;
    setBusy(true);
    setError(null);
    try {
      await invoke<DayReview>('finish_day', { day: selectedDay, ...localDayBounds(selectedDay, dayStart), impact, energy, reflection, nextDayCapacityMin: capacity, nextTaskTitle: nextTask.trim() || null });
      await onSaved();
      onClose();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function restore(id: string) {
    setBusy(true);
    setError(null);
    try {
      await invoke('restore_archived_task', { id });
      const [nextArchived, nextTasks] = await Promise.all([
        invoke<ArchivedTask[]>('list_archived_tasks', { day: selectedDay }),
        invoke<Task[]>('list_today_tasks', { day: selectedDay, ...localDayBounds(selectedDay, dayStart) }),
      ]);
      setArchived(nextArchived);
      setTasks(nextTasks);
      await onSaved();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  function handleDialogKeyDown(event: ReactKeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && !busy) { event.preventDefault(); onClose(); return; }
    if (event.key !== 'Tab') return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'))
      .filter((element) => element.offsetParent !== null);
    if (controls.length === 0) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  function changeCapacity(value: string) {
    const minutes = Number(value);
    setCapacity(Number.isFinite(minutes) ? Math.max(0, Math.min(1440, Math.round(minutes))) : 0);
  }

  const doneCount = tasks.filter((task) => task.isDone).length + archived.filter(({ task }) => task.isDone).length;
  const openCount = tasks.filter((task) => !task.isDone).length;
  const total = worklog.reduce((sum, item) => sum + item.ms, 0);

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <form ref={dialogRef} className="finish-day-dialog" role="dialog" aria-modal="true" aria-labelledby="finish-day-title" aria-describedby="finish-day-description" onSubmit={(event) => void save(event)} onKeyDown={handleDialogKeyDown}>
        <header className="finish-day-header">
          <span className="finish-day-header-icon"><Icon name="nights_stay" /></span>
          <div>
            <h2 id="finish-day-title">Encerrar o dia</h2>
            <p id="finish-day-description">Revê o que fizeste, avalia o dia e prepara o próximo.</p>
          </div>
          <button type="button" className="finish-day-close" onClick={onClose} disabled={busy} aria-label="Fechar" title="Fechar"><Icon name="close" /></button>
        </header>

        <div className="finish-day-date-row">
          <label htmlFor="finish-day-date"><Icon name="event" />Dia a rever</label>
          <input id="finish-day-date" type="date" value={selectedDay} max={day} disabled={busy || loading} onChange={(event) => { if (event.target.value) { setSelectedDay(event.target.value); setNextTask(''); setError(null); } }} />
        </div>

        <nav className="finish-day-steps" aria-label="Etapas da revisão">
          {STEPS.map((item, index) => (
            <button key={item.label} type="button" className={step === index ? 'finish-day-step active' : 'finish-day-step'} disabled={busy || loading} aria-current={step === index ? 'step' : undefined} onClick={() => setStep(index)}>
              <span className="finish-day-step-number">{index + 1}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="finish-day-content">
          {error && <p className="finish-day-error" role="alert">{error}</p>}
          {loading ? (
            <p className="finish-day-loading" role="status"><span className="dialog-spinner" aria-hidden="true" />A carregar o dia…</p>
          ) : step === 0 ? (
            <div className="finish-day-step-body">
              <div className="finish-day-stats">
                <div className="finish-day-stat"><Icon name="task_alt" /><span>Concluídas</span><strong>{doneCount}</strong></div>
                <div className="finish-day-stat"><Icon name="checklist" /><span>Por fazer</span><strong>{openCount}</strong></div>
                <div className="finish-day-stat"><Icon name="timer" /><span>Tempo registado</span><strong>{formatDuration(total)}</strong></div>
              </div>

              <section className="finish-day-section" aria-label="Tempo registado">
                <h3>Atividade do dia</h3>
                {worklog.length === 0 ? (
                  <p className="finish-day-empty">Sem tempo registado neste dia.</p>
                ) : (
                  <ul className="finish-day-list">
                    {worklog.map((entry) => (
                      <li key={entry.taskId}>
                        <span className="finish-day-entry"><strong>{entry.title}</strong><small>{entry.projectTitle}</small></span>
                        <span className="finish-day-duration">{formatDuration(entry.ms)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {archived.length > 0 && (
                <section className="finish-day-section" aria-label="Tarefas arquivadas neste dia">
                  <h3>Arquivadas neste dia <span className="finish-day-count">{archived.length}</span></h3>
                  <ul className="finish-day-list">
                    {archived.map(({ task }) => (
                      <li key={task.id}>
                        <span className="finish-day-entry"><strong>{task.title}</strong></span>
                        <button type="button" className="finish-day-restore" disabled={busy} onClick={() => void restore(task.id)}><Icon name="restart_alt" />Restaurar</button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          ) : step === 1 ? (
            <div className="finish-day-step-body">
              <div className="finish-day-field">
                <div className="finish-day-field-head">
                  <span className="finish-day-label" id="finish-day-impact-label">Impacto do trabalho</span>
                  {impact !== null && <button type="button" className="finish-day-clear" onClick={() => setImpact(null)}>Limpar</button>}
                </div>
                <div className="finish-day-scale" role="group" aria-labelledby="finish-day-impact-label">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button key={value} type="button" className={impact === value ? 'selected' : ''} aria-pressed={impact === value} onClick={() => setImpact(impact === value ? null : value)}>{value}</button>
                  ))}
                </div>
                <div className="finish-day-scale-hints"><span>Baixo</span><span>Alto</span></div>
              </div>

              <div className="finish-day-field">
                <div className="finish-day-field-head">
                  <span className="finish-day-label" id="finish-day-energy-label">Nível de energia</span>
                  {energy !== null && <button type="button" className="finish-day-clear" onClick={() => setEnergy(null)}>Limpar</button>}
                </div>
                <div className="finish-day-scale" role="group" aria-labelledby="finish-day-energy-label">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button key={value} type="button" className={energy === value ? 'selected' : ''} aria-pressed={energy === value} onClick={() => setEnergy(energy === value ? null : value)}>{value}</button>
                  ))}
                </div>
                <div className="finish-day-scale-hints"><span>Sem energia</span><span>Muita energia</span></div>
              </div>

              <label className="finish-day-field" htmlFor="finish-day-reflection">
                <span className="finish-day-label">Reflexão</span>
                <textarea id="finish-day-reflection" rows={5} maxLength={10000} value={reflection} onChange={(event) => setReflection(event.target.value)} placeholder="O que correu bem? O que gostarias de fazer diferente?" />
                <small className="finish-day-hint">Opcional. Fica guardada na revisão deste dia.</small>
              </label>
            </div>
          ) : (
            <div className="finish-day-step-body">
              <div className="finish-day-field">
                <label className="finish-day-label" htmlFor="finish-day-capacity">Disponibilidade para {dayLabel(nextDay)}</label>
                <div className="finish-day-capacity-row">
                  <span className="finish-day-number-input">
                    <input id="finish-day-capacity" type="number" min="0" max="1440" step="15" value={capacity} disabled={busy} onChange={(event) => changeCapacity(event.target.value)} />
                    <small>min</small>
                  </span>
                  <div className="finish-day-presets" role="group" aria-label="Valores rápidos de disponibilidade">
                    {CAPACITY_PRESETS.map((preset) => (
                      <button key={preset.minutes} type="button" className={capacity === preset.minutes ? 'selected' : ''} aria-pressed={capacity === preset.minutes} onClick={() => setCapacity(preset.minutes)}>{preset.label}</button>
                    ))}
                  </div>
                </div>
                <small className="finish-day-hint">Quantos minutos tens disponíveis para planear o próximo dia.</small>
              </div>

              <label className="finish-day-field" htmlFor="finish-day-next-task">
                <span className="finish-day-label">Nova tarefa para amanhã <small>Opcional</small></span>
                <input id="finish-day-next-task" value={nextTask} maxLength={500} disabled={busy} onChange={(event) => setNextTask(event.target.value)} placeholder="Ex.: Preparar reunião de equipa" />
                <small className="finish-day-hint">Fica criada na Caixa de entrada para {shortDay(nextDay)}.</small>
              </label>

              <div className="finish-day-plan-note">
                <Icon name="task_alt" />
                <p>Ao encerrar, as tarefas concluídas são arquivadas e o plano fica disponível no Planeador.</p>
              </div>
            </div>
          )}
        </div>

        <footer className="finish-day-footer">
          <button type="button" className="finish-day-secondary" disabled={busy} onClick={() => step === 0 ? onClose() : setStep(step - 1)}>{step === 0 ? 'Cancelar' : 'Voltar'}</button>
          {step < 2 ? (
            <button type="button" className="finish-day-primary" disabled={busy || loading} onClick={() => setStep(step + 1)}>Continuar<Icon name="chevron_right" /></button>
          ) : (
            <button type="submit" className="finish-day-primary" disabled={busy || loading}>{busy ? 'A encerrar…' : 'Encerrar o dia'}<Icon name="check" /></button>
          )}
        </footer>
      </form>
    </div>
  );
}
