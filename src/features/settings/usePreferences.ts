import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { ThemePreference } from './SettingsView';
import { accentPreset, resolveAccentId, type AccentId } from './accent';
import { DEFAULT_SIDEBAR_VISIBILITY, readSidebarVisibility, type SidebarSection, type SidebarVisibility } from './sidebarVisibility';
import { readTaskSort, type TaskSort } from '../tasks/taskSort';

export function usePreferences(desktop: boolean, setError: (error: string | null) => void) {
  const [theme, setTheme] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('forth-theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark';
  });
  const [completionSoundEnabled, setCompletionSoundEnabled] = useState(() => localStorage.getItem('forth-completion-sound') !== 'off');
  const [accent, setAccent] = useState<AccentId>(() => resolveAccentId(localStorage.getItem('forth-accent')));
  const [sidebarVisibility, setSidebarVisibility] = useState<SidebarVisibility>(() => readSidebarVisibility(localStorage.getItem('forth-sidebar-sections')));
  const [taskSort, setTaskSort] = useState<TaskSort>(() => readTaskSort(localStorage.getItem('forth-task-sort')));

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

  useEffect(() => {
    localStorage.setItem('forth-sidebar-sections', JSON.stringify(sidebarVisibility));
  }, [sidebarVisibility]);

  useEffect(() => {
    localStorage.setItem('forth-task-sort', JSON.stringify(taskSort));
  }, [taskSort]);

  function setSidebarSection(section: SidebarSection, visible: boolean) {
    setSidebarVisibility((current) => ({ ...current, [section]: visible }));
  }

  function resetSidebarVisibility() {
    setSidebarVisibility({ ...DEFAULT_SIDEBAR_VISIBILITY });
  }

  return {
    theme,
    setTheme,
    accent,
    setAccent,
    completionSoundEnabled,
    setCompletionSoundEnabled,
    sidebarVisibility,
    setSidebarSection,
    resetSidebarVisibility,
    taskSort,
    setTaskSort,
  };
}
