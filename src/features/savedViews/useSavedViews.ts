import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { SavedView, SavedViewSection } from '../../types/savedView';

type Params = {
  saving: boolean;
  setSaving: (value: boolean) => void;
  setError: (error: string | null) => void;
  clearActiveTag: () => void;
  setIsSearchView: Dispatch<SetStateAction<boolean>>;
  setIsPomodoroView: Dispatch<SetStateAction<boolean>>;
  setIsSettingsView: Dispatch<SetStateAction<boolean>>;
  setPlanningView: Dispatch<SetStateAction<'none' | 'planner' | 'schedule' | 'ideas'>>;
  closeProjectPages: () => void;
};

export function useSavedViews({
  saving,
  setSaving,
  setError,
  clearActiveTag,
  setIsSearchView,
  setIsPomodoroView,
  setIsSettingsView,
  setPlanningView,
  closeProjectPages,
}: Params) {
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [editingView, setEditingView] = useState<SavedView | null>(null);
  const [viewToDelete, setViewToDelete] = useState<SavedView | null>(null);
  const [draggingViewId, setDraggingViewId] = useState<string | null>(null);
  const draggingViewRef = useRef<string | null>(null);
  const [viewDrop, setViewDrop] = useState<{ viewId: string; position: 'before' | 'after' } | null>(null);

  function selectSavedView(viewId: string) {
    closeProjectPages();
    setActiveViewId(viewId);
    setIsSearchView(false);
    setIsPomodoroView(false);
    setIsSettingsView(false);
    setPlanningView('none');
    clearActiveTag();
  }

  async function saveSavedView(title: string, layout: SavedView['layout'], cols: number, sections: SavedViewSection[]) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await invoke<SavedView>('save_view', { id: editingView?.id ?? null, title, layout, cols, sections });
      setSavedViews((current) => [...current.filter((view) => view.id !== saved.id), saved].sort((a, b) => a.orderKey - b.orderKey));
      setViewDialogOpen(false);
      setEditingView(null);
      selectSavedView(saved.id);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function duplicateSavedView(view: SavedView) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const sections = view.sections.map((section) => ({ ...section, id: crypto.randomUUID() }));
      const saved = await invoke<SavedView>('save_view', { id: null, title: `${view.title} (cópia)`, layout: view.layout, cols: view.cols, sections });
      setSavedViews((current) => [...current, saved]);
      selectSavedView(saved.id);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function toggleSavedViewLayout(view: SavedView) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const layout = view.layout === 'board' ? 'list' : 'board';
      const updated = await invoke<SavedView>('save_view', { id: view.id, title: view.title, layout, cols: view.cols, sections: view.sections });
      setSavedViews((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function deleteSavedView(view: SavedView) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await invoke<boolean>('delete_view', { id: view.id });
      setSavedViews((current) => current.filter((item) => item.id !== view.id));
      if (activeViewId === view.id) setActiveViewId(null);
      setViewToDelete(null);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function moveSavedViewTo(viewId: string, beforeViewId: string | null) {
    setError(null);
    try {
      const updated = await invoke<SavedView[]>('move_saved_view', { viewId, beforeViewId });
      setSavedViews(updated);
    } catch (cause) {
      setError(String(cause));
    } finally {
      draggingViewRef.current = null;
      setDraggingViewId(null);
      setViewDrop(null);
    }
  }

  return {
    savedViews,
    setSavedViews,
    activeViewId,
    setActiveViewId,
    viewDialogOpen,
    setViewDialogOpen,
    editingView,
    setEditingView,
    viewToDelete,
    setViewToDelete,
    draggingViewId,
    setDraggingViewId,
    draggingViewRef,
    viewDrop,
    setViewDrop,
    selectSavedView,
    saveSavedView,
    duplicateSavedView,
    toggleSavedViewLayout,
    deleteSavedView,
    moveSavedViewTo,
  };
}
