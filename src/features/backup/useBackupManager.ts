import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { BackupFile, BackupSummary, ImportSummary } from '../../types/backup';

type Params = {
  saving: boolean;
  setSaving: (value: boolean) => void;
  setError: (error: string | null) => void;
  afterRestore: () => Promise<void>;
};

export function useBackupManager({ saving, setSaving, setError, afterRestore }: Params) {
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [backupLoading, setBackupLoading] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupFile | null>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [backupFormat, setBackupFormat] = useState<'forth' | 'origin'>('forth');

  async function exportBackup() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const summary = await invoke<BackupSummary>('export_backup');
      setBackupStatus(
        `Backup ${summary.name} criado (${summary.tasks} tarefas, ${summary.projects} projetos, ${summary.tags} etiquetas).`,
      );
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  async function openBackups() {
    setBackupsOpen(true);
    setRestoreTarget(null);
    setBackupLoading(true);
    setError(null);
    try {
      setBackups(await invoke<BackupFile[]>('list_backups'));
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBackupLoading(false);
    }
  }

  async function restoreBackup(file: BackupFile) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const summary = await invoke<ImportSummary>(
        backupFormat === 'origin' ? 'import_super_productivity_backup' : 'import_backup',
        { name: file.name },
      );
      await afterRestore();
      setRestoreTarget(null);
      setBackupsOpen(false);
      setBackupStatus(
        `Backup ${backupFormat === 'origin' ? 'importado da origem' : 'restaurado'}: ${summary.tasks} tarefas, ${summary.projects} projetos, ${summary.tags} etiquetas.` +
          (summary.skipped.length > 0 ? ` Modelos ignorados: ${summary.skipped.join(', ')}.` : '') +
          (summary.safetyCopy ? ` Cópia de segurança: ${summary.safetyCopy}.` : ''),
      );
    } catch (cause) {
      setError(String(cause));
    } finally {
      setSaving(false);
    }
  }

  return {
    backupsOpen,
    setBackupsOpen,
    backups,
    backupLoading,
    restoreTarget,
    setRestoreTarget,
    backupStatus,
    backupFormat,
    setBackupFormat,
    exportBackup,
    openBackups,
    restoreBackup,
  };
}
