import type { BackupFile } from '../../types/backup';

type Props = {
  open: boolean;
  saving: boolean;
  error: string | null;
  backups: BackupFile[];
  backupLoading: boolean;
  backupFormat: 'forth' | 'origin';
  restoreTarget: BackupFile | null;
  onClose: () => void;
  onFormatChange: (format: 'forth' | 'origin') => void;
  onRestoreTargetChange: (file: BackupFile | null) => void;
  onRestore: (file: BackupFile) => void;
};

export default function BackupDialog({
  open,
  saving,
  error,
  backups,
  backupLoading,
  backupFormat,
  restoreTarget,
  onClose,
  onFormatChange,
  onRestoreTargetChange,
  onRestore,
}: Props) {
  if (!open) return null;
  return (
    <div className="dialog-backdrop">
      <div
        className="confirm-dialog backups-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="backups-heading"
        onKeyDown={(event) => { if (event.key === 'Escape' && !saving) onClose(); }}
      >
        <h2 id="backups-heading">Backups</h2>
        <div className="backup-format" role="radiogroup" aria-label="Formato do ficheiro">
          <label>
            <input type="radio" name="backup-format" checked={backupFormat === 'forth'} onChange={() => { onFormatChange('forth'); onRestoreTargetChange(null); }} />
            Forth
          </label>
          <label>
            <input type="radio" name="backup-format" checked={backupFormat === 'origin'} onChange={() => { onFormatChange('origin'); onRestoreTargetChange(null); }} />
            Super Productivity
          </label>
        </div>
        <p className="backups-hint">
          {backupFormat === 'origin'
            ? 'Importa um backup exportado pelo Super Productivity (coloca o ficheiro nesta pasta). Importa projetos, tarefas, subtarefas, etiquetas e tempo; restantes modelos são ignorados.'
            : 'Os backups ficam na pasta de dados da aplicação. Restaurar substitui todos os projetos, tarefas, etiquetas e tempos atuais.'}
        </p>
        {error && <p role="alert" className="error">{error}</p>}
        {backupLoading ? (
          <p className="search-message" role="status">A carregar backups…</p>
        ) : backups.length === 0 ? (
          <p className="empty">Ainda não há backups. Usa <strong>Exportar backup</strong> no trilho lateral.</p>
        ) : (
          <ul className="backup-list">
            {backups.map((file) => (
              <li key={file.name}>
                <span className="backup-name">{file.name}</span>
                <span className="backup-meta">
                  {new Date(file.createdAt).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })}
                  {' · '}
                  {(file.size / 1024).toFixed(1)} kB
                </span>
                <button type="button" className="secondary" disabled={saving} onClick={() => onRestoreTargetChange(file)}>
                  {backupFormat === 'origin' ? 'Importar' : 'Restaurar'}
                </button>
              </li>
            ))}
          </ul>
        )}
        {restoreTarget && (
          <div className="backup-confirm">
            <p>
              {backupFormat === 'origin' ? 'Importar' : 'Substituir todos os dados por'}{' '}
              <strong>{restoreTarget.name}</strong>?
            </p>
            <div className="dialog-actions">
              <button type="button" className="secondary" disabled={saving} onClick={() => onRestoreTargetChange(null)}>Cancelar</button>
              <button type="button" className="destructive" disabled={saving} onClick={() => onRestore(restoreTarget)}>
                {saving ? 'A importar…' : backupFormat === 'origin' ? 'Importar' : 'Restaurar'}
              </button>
            </div>
          </div>
        )}
        <div className="dialog-actions">
          <button type="button" className="primary" onClick={onClose}>Fechar</button>
        </div>
      </div>
    </div>
  );
}
