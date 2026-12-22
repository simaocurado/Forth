import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { SavedView } from '../../types/savedView';
import type { Tag } from '../../types/tag';

type Params = {
  saving: boolean;
  setSaving: (value: boolean) => void;
  setError: (error: string | null) => void;
  tags: Tag[];
  setTags: Dispatch<SetStateAction<Tag[]>>;
  savedViews: SavedView[];
  setSavedViews: Dispatch<SetStateAction<SavedView[]>>;
  activeProjectId: string | null;
  refreshTasks: (projectId: string) => Promise<void>;
  activeTagId: string | null;
  setActiveTagId: Dispatch<SetStateAction<string | null>>;
  setDataVersion: Dispatch<SetStateAction<number>>;
  setNotice: Dispatch<SetStateAction<string | null>>;
  selectTag: (tagId: string) => void;
};

export function useTagActions({
  saving,
  setSaving,
  setError,
  tags,
  setTags,
  savedViews,
  setSavedViews,
  activeProjectId,
  refreshTasks,
  activeTagId,
  setActiveTagId,
  setDataVersion,
  setNotice,
  selectTag,
}: Params) {
  const [tagsManagerOpen, setTagsManagerOpen] = useState(false);
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null);
  const [tagDialogOpen, setTagDialogOpen] = useState(false);
  const [tagTitle, setTagTitle] = useState('');
  const [missingTagTarget, setMissingTagTarget] = useState<{ viewId: string; tagId: string } | null>(null);
  const [tagRenameTarget, setTagRenameTarget] = useState<Tag | null>(null);
  const [tagRenameTitle, setTagRenameTitle] = useState('');
  const [newTagTitle, setNewTagTitle] = useState('');

  async function addTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tagTitle.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const tag = await invoke<Tag>('create_tag', { title: tagTitle });
      setTags((current) => [...current, tag].sort((a, b) => a.title.localeCompare(b.title, 'pt-PT')));
      setTagTitle('');
      setTagDialogOpen(false);
      if (missingTagTarget) {
        setMissingTagTarget(null);
        const view = savedViews.find((item) => item.id === missingTagTarget.viewId);
        if (view) {
          const sections = view.sections.map((section) => ({
            ...section,
            includedTagIds: section.includedTagIds.map((id) => id === missingTagTarget.tagId ? tag.id : id),
            excludedTagIds: section.excludedTagIds.map((id) => id === missingTagTarget.tagId ? tag.id : id),
          }));
          const updated = await invoke<SavedView>('save_view', { id: view.id, title: view.title, layout: view.layout, cols: view.cols, sections });
          setSavedViews((current) => current.map((item) => item.id === updated.id ? updated : item));
        }
      } else {
        selectTag(tag.id);
      }
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function renameTagFromMenu(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tagRenameTarget || saving) return;
    const title = tagRenameTitle.trim();
    if (!title || title === tagRenameTarget.title) {
      setTagRenameTarget(null);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await invoke<Tag>('rename_tag', { id: tagRenameTarget.id, title });
      setTags((current) => current
        .map((tag) => tag.id === updated.id ? updated : tag)
        .sort((left, right) => left.title.localeCompare(right.title, 'pt-PT')));
      setTagRenameTarget(null);
      setNotice('Etiqueta renomeada.');
      if (activeProjectId) await refreshTasks(activeProjectId);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  function openTagsManager() {
    setError(null);
    setTagToDelete(null);
    setTagDrafts(Object.fromEntries(tags.map((tag) => [tag.id, tag.title])));
    setTagsManagerOpen(true);
  }

  async function renameTag(tag: Tag) {
    const draft = tagDrafts[tag.id]?.trim() ?? '';
    if (!draft || draft === tag.title || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await invoke<Tag>('rename_tag', { id: tag.id, title: draft });
      setTags((current) =>
        current
          .map((item) => (item.id === updated.id ? updated : item))
          .sort((left, right) => left.title.localeCompare(right.title, 'pt-PT')),
      );
      setTagDrafts((current) => ({ ...current, [updated.id]: updated.title }));
      if (activeProjectId) await refreshTasks(activeProjectId);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteTag() {
    if (!tagToDelete || saving) return;
    const tag = tagToDelete;
    setSaving(true);
    setError(null);
    try {
      await invoke<void>('delete_tag', { id: tag.id });
      setTags((current) => current.filter((item) => item.id !== tag.id));
      setTagDrafts((current) => {
        const next = { ...current };
        delete next[tag.id];
        return next;
      });
      setTagToDelete(null);
      if (activeTagId === tag.id) {
        setActiveTagId(null);
      }
      setDataVersion((version) => version + 1);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  return {
    tagsManagerOpen,
    setTagsManagerOpen,
    tagDrafts,
    setTagDrafts,
    tagToDelete,
    setTagToDelete,
    tagDialogOpen,
    setTagDialogOpen,
    tagTitle,
    setTagTitle,
    setMissingTagTarget,
    tagRenameTarget,
    setTagRenameTarget,
    tagRenameTitle,
    setTagRenameTitle,
    newTagTitle,
    setNewTagTitle,
    addTag,
    renameTagFromMenu,
    openTagsManager,
    renameTag,
    confirmDeleteTag,
  };
}
