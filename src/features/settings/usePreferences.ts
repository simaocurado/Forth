import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { ThemePreference } from './SettingsView';
import { accentPreset, resolveAccentId, type AccentId } from './accent';

export function usePreferences(desktop: boolean, setError: (error: string | null) => void) {
  const [theme, setTheme] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('forth-theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark';
  });
  const [completionSoundEnabled, setCompletionSoundEnabled] = useState(() => localStorage.getItem('forth-completion-sound') !== 'off');
  const [accent, setAccent] = useState<AccentId>(() => resolveAccentId(localStorage.getItem('forth-accent')));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('forth-theme', theme);
    if (desktop) void getCurrentWindow().setTheme(theme === 'system' ? null : theme).catch((cause: unknown) => setError(String(cause)));
  }, [theme, desktop]);

  useEffect(() => {
    const preset = accentPreset(accent);
    document.documentElement.style.setProperty('--accent-dark', preset.dark);
    document.documentElement.style.setProperty('--accent-light', preset.light);
    localStorage.setItem('forth-accent', preset.id);
  }, [accent]);

  return { theme, setTheme, accent, setAccent, completionSoundEnabled, setCompletionSoundEnabled };
}
