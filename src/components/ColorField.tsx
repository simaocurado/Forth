import Icon from './Icon';

export type ColorOption = { value: string; label: string };

type Props = {
  id: string;
  label: string;
  value: string;
  presets: readonly ColorOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
};

export default function ColorField({ id, label, value, presets, onChange, disabled = false }: Props) {
  const active = value.toLowerCase();
  return (
    <fieldset className="color-field">
      <legend>{label}</legend>
      <div className="color-options" role="group" aria-label={`${label} — cores predefinidas`}>
        {presets.map((preset) => {
          const selected = active === preset.value;
          return (
            <button
              key={preset.value}
              type="button"
              className={selected ? 'color-swatch selected' : 'color-swatch'}
              style={{ backgroundColor: preset.value }}
              disabled={disabled}
              onClick={() => onChange(preset.value)}
              aria-label={`${preset.label}${selected ? ' (selecionada)' : ''}`}
              aria-pressed={selected}
              title={preset.label}
            >
              {selected && <Icon name="check" />}
            </button>
          );
        })}
      </div>
      <label className="color-custom" htmlFor={id}>
        <Icon name="palette" />
        <span className="color-custom-text">
          <strong>Outra cor</strong>
          <small>{active.toUpperCase()}</small>
        </span>
        <input
          id={id}
          type="color"
          value={active}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value.toLowerCase())}
          aria-label="Escolher uma cor personalizada"
        />
      </label>
    </fieldset>
  );
}
