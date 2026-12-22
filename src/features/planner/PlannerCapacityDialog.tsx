import { useState, type FormEvent } from 'react';
import Icon from '../../components/Icon';
import { Dialog, DialogHeader } from '../../components/Dialog';

type Props = {
  dayLabel: string;
  initialMinutes: number;
  onClose: () => void;
  onSave: (minutes: number) => Promise<void>;
};

const PRESETS = [
  { minutes: 120, label: '2h' },
  { minutes: 240, label: '4h' },
  { minutes: 360, label: '6h' },
  { minutes: 480, label: '8h' },
  { minutes: 600, label: '10h' },
];

function hoursLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}min`;
}

export default function PlannerCapacityDialog({ dayLabel, initialMinutes, onClose, onSave }: Props) {
  const [draft, setDraft] = useState(String(initialMinutes));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = Number(draft);
  const valid = draft.trim() !== '' && Number.isInteger(parsed) && parsed >= 0 && parsed <= 1440;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !valid) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(parsed);
      onClose();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      onClose={onClose}
      busy={saving}
      onSubmit={(event) => void submit(event)}
      className="confirm-dialog planner-capacity-dialog dialog-form"
      labelledBy="planner-capacity-title"
      describedBy="planner-capacity-description"
      initialFocusSelector="#planner-capacity-input"
    >
      <DialogHeader
        icon="settings"
        title="Tempo disponível"
        titleId="planner-capacity-title"
        description={`Define quanto tempo tens disponível em ${dayLabel}.`}
        descriptionId="planner-capacity-description"
        onClose={onClose}
        busy={saving}
      />
      <label className="dialog-field" htmlFor="planner-capacity-input">
        <span>Disponibilidade (min)</span>
        <span className="dialog-input-wrap">
          <Icon name="timer" />
          <input
            id="planner-capacity-input"
            type="number"
            min="0"
            max="1440"
            step="15"
            required
            value={draft}
            disabled={saving}
            onChange={(event) => { setDraft(event.target.value); setError(null); }}
          />
          <small>{valid ? `= ${hoursLabel(parsed)}` : '0–1440 min'}</small>
        </span>
      </label>
      <div className="planner-capacity-presets" role="group" aria-label="Valores rápidos de disponibilidade">
        {PRESETS.map((preset) => (
          <button
            key={preset.minutes}
            type="button"
            className={valid && parsed === preset.minutes ? 'selected' : ''}
            aria-pressed={valid && parsed === preset.minutes}
            disabled={saving}
            onClick={() => { setDraft(String(preset.minutes)); setError(null); }}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <p className="dialog-info">
        <Icon name="info" />
        <span>Esta disponibilidade é usada na coluna deste dia do Planeador e fica guardada na revisão do dia anterior.</span>
      </p>
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancelar</button>
        <button type="submit" className="primary" disabled={saving || !valid}>
          <Icon name="save" />{saving ? 'A guardar…' : 'Guardar'}
        </button>
      </div>
    </Dialog>
  );
}
