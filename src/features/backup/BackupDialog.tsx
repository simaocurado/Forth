import Icon from '../../components/Icon';
import { Dialog, DialogHeader } from '../../components/Dialog';
import type { BackupFile } from '../../types/backup';

type Props = {
  open: boolean;
  saving: boolean;
  error: string | null;
  backups: BackupFile[];
  backupLoading: boolean;
  restoreTarget: BackupFile | null;
  onClose: () => void;
  onRestoreTargetChange: (file: BackupFile | null) => void;
  onRestore: (file: BackupFile) => void;
};

export default function BackupDialog({
  open,
  saving,
  error,
  backups,
  backupLoading,
  restoreTarget,
  onClose,
  onRestoreTargetChange,
  onRestore,
}: Props) {
  if (!open) return null;
  return (
    <Dialog
      onClose={onClose}
      busy={saving}
      className="confirm-dialog backups-dialog dialog-form"
      labelledBy="backups-heading"
      describedBy="backups-description"
      initialFocusSelector=".dialog-actions .primary"
    >
      <DialogHeader
        icon="backup"
        title="Backups"
        titleId="backups-heading"
        description="Restaura um backup guardado do Forth."
        descriptionId="backups-description"
        onClose={onClose}
        busy={saving}
      />
      <p className="dialog-info">
        <Icon name="info" />
        <span>Os backups ficam na pasta de dados da aplicação. Restaurar substitui todos os projetos, tarefas, etiquetas e tempos atuais e guarda antes uma cópia de segurança.</span>
      </p>
      {error && <p role="alert" className="error dialog-error">{error}</p>}
      {backupLoading ? (
        <p className="dialog-loading" role="status"><span className="dialog-spinner" aria-hidden="true" />A carregar backups…</p>
      ) : backups.length === 0 ? (
        <p className="dialog-empty"><Icon name="inventory_2" />Ainda não há backups. Usa <strong>Exportar backup</strong> nas Configurações.</p>
      ) : (
        <ul className="backup-list">
          {backups.map((file) => (
            <li key={file.name} className={restoreTarget?.name === file.name ? 'selected' : undefined}>
              <span className="backup-item-icon"><Icon name="description" /></span>
              <span className="backup-item-text">
                <span className="backup-name">{file.name}</span>
                <span className="backup-meta">
                  {new Date(file.createdAt).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })}
                  {' · '}
                  {(file.size / 1024).toFixed(1)} kB
                </span>
              </span>
              <button type="button" className="secondary" disabled={saving} onClick={() => onRestoreTargetChange(file)}>
                <Icon name="restore" />Restaurar
              </button>
            </li>
          ))}
        </ul>
      )}
      {restoreTarget && (
        <div className="dialog-inline-confirm" role="group" aria-label="Confirmar restauro">
          <p>
            <Icon name="warning" />
            <span>
              Substituir todos os dados por <strong>{restoreTarget.name}</strong>? É criada uma cópia de segurança antes de continuar.
            </span>
          </p>
          <div className="dialog-actions">
            <button type="button" className="secondary" disabled={saving} onClick={() => onRestoreTargetChange(null)}>Cancelar</button>
            <button type="button" className="destructive" disabled={saving} onClick={() => onRestore(restoreTarget)}>
              <Icon name="restore" />{saving ? 'A restaurar…' : 'Restaurar'}
            </button>
          </div>
        </div>
      )}
      <div className="dialog-actions">
        <button type="button" className="primary" onClick={onClose}>
          <Icon name="check" />Fechar
        </button>
      </div>
    </Dialog>
  );
}
