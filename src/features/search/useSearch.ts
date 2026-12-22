import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { TaskSearchResponse } from '../../types/search';

export function useSearch(desktop: boolean, isSearchView: boolean, setError: (error: string | null) => void) {
  const [searchQuery, setSearchQuery] = useState('');
  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [searchResponse, setSearchResponse] = useState<TaskSearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  useEffect(() => {
    if (!desktop || !isSearchView) return;
    const query = searchQuery.trim();
    if (!query) {
      setError(null);
      setSearchResponse(null);
      setSearchLoading(false);
      return;
    }
    let active = true;
    setError(null);
    setSearchResponse(null);
    setSearchLoading(true);
    const timer = window.setTimeout(() => {
      invoke<TaskSearchResponse>('search_tasks', { query, includeCompleted })
        .then((response) => { if (active) setSearchResponse(response); })
        .catch((cause: unknown) => { if (active) setError(String(cause)); })
        .finally(() => { if (active) setSearchLoading(false); });
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [desktop, isSearchView, searchQuery, includeCompleted]);

  useEffect(() => {
    if (!isSearchView) {
      setSearchQuery('');
      return;
    }
    const frame = requestAnimationFrame(() => document.getElementById('global-search')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isSearchView]);

  return {
    searchQuery,
    setSearchQuery,
    includeCompleted,
    setIncludeCompleted,
    searchResponse,
    searchLoading,
  };
}
