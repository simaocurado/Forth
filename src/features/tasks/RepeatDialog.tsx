import { useEffect, useState, type FormEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Icon from '../../components/Icon';
import { Dialog, DialogHeader } from '../../components/Dialog';
import { localDayKey } from '../../lib/date';
import type { Task } from '../../types/task';

type RepeatRule = { id: string; taskId: string; anchorDay: string; cycle: string; every: number; weekdays: number[]; untilDay: string | null; paused: boolean };
type Props = { task: Task; todayDay: string; onClose: () => void; onChanged: () => Promise<void> };
const weekDays = [
  { day: 1, label: 'Seg' },
  { day: 2, label: 'Ter' },
  { day: 3, label: 'Qua' },
  { day: 4, label: 'Qui' },
  { day: 5, label: 'Sex' },
  { day: 6, label: 'Sáb' },
  { day: 0, label: 'Dom' },
];
const unitLabels: Record<string, string> = { DAILY: 'dias', WEEKLY: 'semanas', MONTHLY: 'meses', YEARLY: 'anos' };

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

  const valid = Boolean(anchorDay) && every >= 1 && every <= 365 && (cycle !== 'WEEKLY' || weekdays.length > 0);

  return (
    <Dialog
      onClose={onClose}
      busy={saving}
      onSubmit={(event) => void save(event)}
      className="confirm-dialog repeat-dialog dialog-form"
      labelledBy="repeat-heading"
      describedBy="repeat-task"
      initialFocusSelector="#repeat-anchor"
    >
      <DialogHeader
        icon="repeat"
        title="Repetir tarefa"
        titleId="repeat-heading"
        description={task.title}
        descriptionId="repeat-task"
        onClose={onClose}
        busy={saving}
      />
      {loading ? (
        <p className="dialog-loading" role="status"><span className="dialog-spinner" aria-hidden="true" />A carregar repetição…</p>
      ) : (
        <>
          <div className="dialog-field-row">
            <label className="dialog-field" htmlFor="repeat-anchor">
              <span>Início</span>
              <span className="dialog-input-wrap">
                <Icon name="event" />
                <input id="repeat-anchor" type="date" required disabled={saving} value={anchorDay} onChange={(event) => setAnchorDay(event.target.value)} />
              </span>
            </label>
            <label className="dialog-field" htmlFor="repeat-cycle">
              <span>Frequência</span>
              <span className="dialog-select-wrap">
                <Icon name="repeat" />
                <select id="repeat-cycle" disabled={saving} value={cycle} onChange={(event) => setCycle(event.target.value)}>
                  <option value="DAILY">Diariamente</option>
                  <option value="WEEKLY">Semanalmente</option>
                  <option value="MONTHLY">Mensalmente</option>
                  <option value="YEARLY">Anualmente</option>
                </select>
                <Icon name="expand_more" />
              </span>
            </label>
          </div>
          {task.dueWithTime !== null && (
            <p className="dialog-info">
              <Icon name="info" />
              <span>Esta tarefa tem uma hora marcada. Guardar a repetição passa a usar apenas a data.</span>
            </p>
          )}
          <div className="dialog-field-row">
            <label className="dialog-field" htmlFor="repeat-every">
              <span>Repetir a cada</span>
              <span className="dialog-input-wrap repeat-every-input">
                <Icon name="tag" />
                <input id="repeat-every" type="number" min="1" max="365" required disabled={saving} value={every} onChange={(event) => setEvery(Number(event.target.value))} />
                <small>{unitLabels[cycle]}</small>
              </span>
            </label>
            <label className="dialog-field" htmlFor="repeat-until">
              <span>Até (opcional)</span>
              <span className="dialog-input-wrap">
                <Icon name="event_busy" />
                <input id="repeat-until" type="date" min={anchorDay} disabled={saving} value={untilDay} onChange={(event) => setUntilDay(event.target.value)} />
              </span>
            </label>
          </div>
          {cycle === 'WEEKLY' && (
            <fieldset className="repeat-weekdays-field">
              <legend>Dias da semana</legend>
              <div className="repeat-weekdays">
                {weekDays.map(({ day, label }) => (
                  <button
                    key={day}
                    type="button"
                    className={weekdays.includes(day) ? 'repeat-weekday selected' : 'repeat-weekday'}
                    aria-pressed={weekdays.includes(day)}
                    disabled={saving}
                    onClick={() => setWeekdays((current) => current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort())}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <label className="dialog-check-card">
            <input type="checkbox" checked={paused} disabled={saving} onChange={(event) => setPaused(event.target.checked)} />
            <span>
              <strong>Pausar novas tarefas</strong>
              <small>A repetição fica guardada, mas não cria novas ocorrências.</small>
            </span>
          </label>
          <p className="dialog-info">
            <Icon name="info" />
            <span>Ao concluir, a próxima tarefa é criada no mesmo projeto, com notas, etiquetas e estimativa. Datas passadas são saltadas.</span>
          </p>
          {error && <p className="error dialog-error" role="alert">{error}</p>}
          {confirmRemove && (
            <p className="dialog-danger-note" role="status">Remover a repetição desta tarefa? As tarefas anteriores mantêm-se.</p>
          )}
          <div className="dialog-actions">
            {confirmRemove ? (
              <>
                <button type="button" className="secondary" disabled={saving} onClick={() => setConfirmRemove(false)}>Manter repetição</button>
                <button type="button" className="destructive" disabled={saving} onClick={() => void remove()}>
                  <Icon name="delete" />{saving ? 'A remover…' : 'Confirmar remoção'}
                </button>
              </>
            ) : (
              <>
                {existing && (
                  <button type="button" className="dialog-quiet-danger" disabled={saving} onClick={() => setConfirmRemove(true)}>
                    <Icon name="delete_outline" />Remover repetição
                  </button>
                )}
                <button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancelar</button>
                <button type="submit" className="primary" disabled={saving || !valid}>
                  <Icon name="save" />{saving ? 'A guardar…' : 'Guardar'}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}
