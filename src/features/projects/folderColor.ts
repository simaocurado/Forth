export const DEFAULT_FOLDER_COLOR = '#b967d3';

export const FOLDER_COLOR_PRESETS = [
  { value: '#b967d3', label: 'Roxo' },
  { value: '#e07a3f', label: 'Laranja' },
  { value: '#3b82f6', label: 'Azul' },
  { value: '#3a9d6a', label: 'Verde' },
  { value: '#2a9d9a', label: 'Verde-água' },
  { value: '#d45a9a', label: 'Rosa' },
  { value: '#b8860b', label: 'Amarelo' },
  { value: '#d6564b', label: 'Vermelho' },
] as const;

export function normalizeFolderColor(value: string | null | undefined): string {
  const color = value?.trim().toLowerCase();
  return color && /^#[0-9a-f]{6}$/.test(color) ? color : DEFAULT_FOLDER_COLOR;
}
