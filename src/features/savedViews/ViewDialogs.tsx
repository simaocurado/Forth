import type { Dispatch, SetStateAction } from 'react';
import Icon from '../../components/Icon';
import { Dialog, DialogHeader } from '../../components/Dialog';
import type { SavedView } from '../../types/savedView';

type DeleteViewDialogProps = { saving: boolean; viewToDelete: SavedView; setViewToDelete: Dispatch<SetStateAction<SavedView | null>>; deleteSavedView: (view: SavedView) => Promise<void> };

export function DeleteViewDialog({ saving, viewToDelete, setViewToDelete, deleteSavedView }: DeleteViewDialogProps) {
  const close = () => setViewToDelete(null);
  return (
    <Dialog
      onClose={close}
      busy={saving}
      className="confirm-dialog dialog-confirm dialog-danger"
      labelledBy="delete-view-heading"
      describedBy="delete-view-description"
      initialFocusSelector=".dialog-actions .secondary"
    >
      <DialogHeader icon="delete" tone="danger" title="Excluir vista?" titleId="delete-view-heading" onClose={close} busy={saving} />
      <div className="dialog-target">
        <Icon name={viewToDelete.layout === 'board' ? 'view_kanban' : 'view_list'} />
        <span>{viewToDelete.title}</span>
      </div>
      <p id="delete-view-description" className="dialog-copy">As tarefas e os projetos mantêm-se. A vista e a sua disposição são removidas.</p>
      <div className="dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="button" className="destructive" disabled={saving} onClick={() => void deleteSavedView(viewToDelete)}>
          <Icon name="delete" />{saving ? 'A excluir…' : 'Excluir vista'}
        </button>
      </div>
    </Dialog>
  );
}
