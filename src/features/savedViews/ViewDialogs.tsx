import type { Dispatch, SetStateAction } from 'react';
import type { SavedView } from '../../types/savedView';

type DeleteViewDialogProps = { saving: boolean; viewToDelete: SavedView; setViewToDelete: Dispatch<SetStateAction<SavedView | null>>; deleteSavedView: (view: SavedView) => Promise<void> };

export function DeleteViewDialog({ saving, viewToDelete, setViewToDelete, deleteSavedView }: DeleteViewDialogProps) {
  return (
<div className="dialog-backdrop"><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-view-heading" onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setViewToDelete(null); }}><h2 id="delete-view-heading">Excluir vista?</h2><p>{viewToDelete.title}</p><p>As tarefas e os projetos mantêm-se.</p><div className="dialog-actions"><button type="button" className="secondary" autoFocus disabled={saving} onClick={() => setViewToDelete(null)}>Cancelar</button><button type="button" className="destructive" disabled={saving} onClick={() => void deleteSavedView(viewToDelete)}>Excluir</button></div></div></div>
  );
}
