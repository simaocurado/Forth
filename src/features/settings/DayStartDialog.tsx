import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import Icon from '../../components/Icon';

type Props = {
  initialValue: string;
  onClose: () => void;
  onSave: (time: string) => Promise<void>;
};

const PRESETS = ['00:00', '04:00', '06:00', '08:00'];

export default function DayStartDialog({ initialValue, onClose, onSave }: Props) {
  const [value, setValue] = useState(initialValue || '00:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLInputElement>('#day-start-time')?.focus());
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && !busy) { event.preventDefault(); onClose(); return; }
    if (event.key !== 'Tab') return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')).filter((element) => element.offsetParent !== null);
    if (controls.length === 0) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !value) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(value);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onClose(); }}>
      <form ref={dialogRef} className="confirm-dialog day-start-dialog" role="dialog" aria-modal="true" aria-labelledby="day-start-heading" aria-describedby="day-start-description" onSubmit={(event) => void submit(event)} onKeyDown={handleKeyDown}>
        <div className="day-start-head">
          <span className="day-start-head-icon"><Icon name="schedule" /></span>
          <div>
            <h2 id="day-start-heading">Início do dia</h2>
            <p id="day-start-description">Define a hora em que o teu dia lógico começa.</p>
          </div>
          <button type="button" className="day-start-close" disabled={busy} onClick={onClose} aria-label="Fechar" title="Fechar"><Icon name="close" /></button>
        </div>
        <div className="day-start-field">
          <label htmlFor="day-start-time">Hora de início</label>
          <div className="day-start-time-row">
            <span className="day-start-time-input"><Icon name="schedule" /><input id="day-start-time" type="time" required value={value} disabled={busy} onChange={(event) => { setValue(event.target.value); setError(null); }} /></span>
            <span className="day-start-preview">{value === '00:00' ? 'O dia começa à meia-noite.' : `O dia começa às ${value}.`}<small>Tarefas antes desta hora contam para o dia anterior.</small></span>
          </div>
        </div>
        <div className="day-start-field">
          <span className="day-start-field-label">Valores rápidos</span>
          <div className="day-start-presets" role="group" aria-label="Valores rápidos para o início do dia">
            {PRESETS.map((preset) => (
              <button key={preset} type="button" className={value === preset ? 'selected' : ''} aria-pressed={value === preset} disabled={busy} onClick={() => { setValue(preset); setError(null); }}>{preset === '00:00' ? 'Meia-noite' : preset}</button>
            ))}
          </div>
          <small className="day-start-hint">Usado em Hoje, Planeador e revisão do dia. Alterar não move tarefas nem muda o horário atual.</small>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancelar</button>
          <button type="submit" className="primary" disabled={busy || !value}>{busy ? 'A guardar…' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}
