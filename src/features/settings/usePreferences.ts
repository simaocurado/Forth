import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { ThemePreference } from './SettingsView';

export function usePreferences(desktop: boolean, setError: (error: string | null) => void) {
  const [theme, setTheme] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('forth-theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark';
  });
  const [completionSoundEnabled, setCompletionSoundEnabled] = useState(() => localStorage.getItem('forth-completion-sound') !== 'off');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('forth-theme', theme);
    if (desktop) void getCurrentWindow().setTheme(theme === 'system' ? null : theme).catch((cause: unknown) => setError(String(cause)));
  }, [theme, desktop]);

  return { theme, setTheme, completionSoundEnabled, setCompletionSoundEnabled };
}
