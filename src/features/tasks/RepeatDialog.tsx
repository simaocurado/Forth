import { useEffect, useState, type FormEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { localDayKey } from '../../lib/date';
import type { Task } from '../../types/task';

type RepeatRule = { id: string; taskId: string; anchorDay: string; cycle: string; every: number; weekdays: number[]; untilDay: string | null; paused: boolean };
type Props = { task: Task; todayDay: string; onClose: () => void; onChanged: () => Promise<void> };
const weekDays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function RepeatDialog({ task, todayDay, onClose, onChanged }: Props) {
  const [existing, setExisting] = useState<RepeatRule | null>(null);
  const [cycle, setCycle] = useState('DAILY');
  const [every, setEvery] = useState(1);
  const [weekdays, setWeekdays] = useState<number[]>([new Date(`${todayDay}T12:00:00`).getDay()]);
  const [anchorDay, setAnchorDay] = useState(task.dueDay ?? (task.dueWithTime === null ? todayDay : localDayKey(new Date(task.dueWithTime))));
  const [untilDay, setUntilDay] = useState('');
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    let active = true;
    invoke<RepeatRule | null>('get_repeat_rule', { taskId: task.id }).then((rule) => {
      if (!active) return;
      setExisting(rule);
      if (rule) { setCycle(rule.cycle); setEvery(rule.every); setWeekdays(rule.weekdays.length ? rule.weekdays : weekdays); setAnchorDay(rule.anchorDay); setUntilDay(rule.untilDay ?? ''); setPaused(rule.paused); }
    }).catch((cause) => { if (active) setError(String(cause)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [task.id]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setError(null);
    try {
      await invoke('save_repeat_rule', { taskId: task.id, anchorDay, cycle, every, weekdays: cycle === 'WEEKLY' ? weekdays : [], untilDay: untilDay || null, paused, completionDay: todayDay });
      await onChanged();
      onClose();
    } catch (cause) { setError(String(cause)); } finally { setSaving(false); }
  }

  async function remove() {
    setSaving(true); setError(null);
    try { await invoke('delete_repeat_rule', { taskId: task.id }); await onChanged(); onClose(); }
    catch (cause) { setError(String(cause)); } finally { setSaving(false); }
  }

  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <form className="confirm-dialog repeat-dialog" role="dialog" aria-modal="true" aria-label="Repetição da tarefa" onSubmit={(event) => void save(event)} onKeyDown={(event) => { if (event.key === 'Escape' && !saving) onClose(); }}>
      <h2>Repetir tarefa</h2><p>{task.title}</p>
      {loading ? <p>A carregar…</p> : <>
        <label>Início<input type="date" required value={anchorDay} onChange={(event) => setAnchorDay(event.target.value)} /></label>
        {task.dueWithTime !== null && <p className="create-hint">Esta tarefa tem uma hora marcada. Guardar a repetição passa a usar apenas a data.</p>}
        <label>Frequência<select value={cycle} onChange={(event) => setCycle(event.target.value)}><option value="DAILY">Diariamente</option><option value="WEEKLY">Semanalmente</option><option value="MONTHLY">Mensalmente</option><option value="YEARLY">Anualmente</option></select></label>
        <label>Repetir a cada <input type="number" min="1" max="365" required value={every} onChange={(event) => setEvery(Number(event.target.value))} /> {cycle === 'DAILY' ? 'dias' : cycle === 'WEEKLY' ? 'semanas' : cycle === 'MONTHLY' ? 'meses' : 'anos'}</label>
        {cycle === 'WEEKLY' && <fieldset><legend>Dias da semana</legend><div className="repeat-weekdays">{weekDays.map((name, day) => <label key={day}><input type="checkbox" checked={weekdays.includes(day)} onChange={() => setWeekdays((current) => current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort())} />{name}</label>)}</div></fieldset>}
        <label>Até (opcional)<input type="date" min={anchorDay} value={untilDay} onChange={(event) => setUntilDay(event.target.value)} /></label>
        <label className="repeat-pause"><input type="checkbox" checked={paused} onChange={(event) => setPaused(event.target.checked)} /> Pausar novas tarefas</label>
        <p className="create-hint">Ao concluir, a próxima tarefa é criada no mesmo projeto, com notas, etiquetas e estimativa. Datas passadas são saltadas.</p>
        {error && <p className="error" role="alert">{error}</p>}
        {confirmRemove && <p className="dialog-danger-note" role="status">Remover a repetição desta tarefa? As tarefas anteriores mantêm-se.</p>}
        <div className="dialog-actions">{existing && <button type="button" className="destructive" disabled={saving} onClick={() => confirmRemove ? void remove() : setConfirmRemove(true)}>{confirmRemove ? 'Confirmar remoção' : 'Remover repetição'}</button>}{confirmRemove ? <button type="button" className="secondary" onClick={() => setConfirmRemove(false)}>Manter repetição</button> : <><button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancelar</button><button type="submit" className="primary" disabled={saving || !anchorDay || every < 1 || every > 365 || (cycle === 'WEEKLY' && weekdays.length === 0)}>Guardar</button></>}</div>
      </>}
    </form>
  </div>;
}
