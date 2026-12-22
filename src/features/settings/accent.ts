export type AccentId = 'orange' | 'blue' | 'green' | 'teal' | 'pink' | 'purple' | 'red' | 'yellow';

export type AccentPreset = {
  id: AccentId;
  label: string;
  dark: string;
  light: string;
};

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: 'orange', label: 'Laranja', dark: '#ffad70', light: '#ad4b13' },
  { id: 'blue', label: 'Azul', dark: '#7fb2ff', light: '#2f62b3' },
  { id: 'green', label: 'Verde', dark: '#82d6a6', light: '#1f7a4d' },
  { id: 'teal', label: 'Verde-água', dark: '#74d6d1', light: '#0e7470' },
  { id: 'pink', label: 'Rosa', dark: '#f39cc6', light: '#a63a6e' },
  { id: 'purple', label: 'Roxo', dark: '#b79cff', light: '#5b3fb5' },
  { id: 'red', label: 'Vermelho', dark: '#f39288', light: '#a8382f' },
  { id: 'yellow', label: 'Amarelo', dark: '#f2cc6d', light: '#8a6110' },
];

export const DEFAULT_ACCENT: AccentId = 'orange';

export function resolveAccentId(value: string | null | undefined): AccentId {
  return ACCENT_PRESETS.some((preset) => preset.id === value) ? value as AccentId : DEFAULT_ACCENT;
}

export function accentPreset(id: AccentId): AccentPreset {
  return ACCENT_PRESETS.find((preset) => preset.id === id) ?? ACCENT_PRESETS[0];
}
