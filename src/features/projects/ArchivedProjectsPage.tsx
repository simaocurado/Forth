import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Icon from '../../components/Icon';
import type { Project } from '../../types/project';

type Props = {
  onClose: () => void;
  onRestored: () => Promise<void>;
};

export default function ArchivedProjectsPage({ onClose, onRestored }: Props) {
  const [archived, setArchived] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    setLoading(true);
    invoke<Project[]>('list_archived_projects')
      .then((items) => { if (active) setArchived(items); })
      .catch((cause) => { if (active) setError(String(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => pageRef.current?.querySelector<HTMLButtonElement>('.project-page-back')?.focus());
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);

  async function restore(projectId: string) {
    if (restoringId) return;
    setRestoringId(projectId);
    setError(null);
    try {
      await invoke('set_project_status', { projectId, isCompleted: false, isArchived: false });
      setArchived((current) => current.filter((project) => project.id !== projectId));
      await onRestored();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <section ref={pageRef} className="project-panel project-page archived-projects-page" aria-labelledby="archived-projects-title">
      <div className="project-page-topbar">
        <button type="button" className="project-page-back" onClick={onClose}><Icon name="arrow_back" />Voltar às configurações</button>
      </div>
      <header className="project-page-header">
        <span className="project-page-header-icon"><Icon name="inventory_2" /></span>
        <div>
          <span className="project-panel-eyebrow">Projetos</span>
          <h2 id="archived-projects-title">Projetos arquivados</h2>
          <p>Projetos arquivados ficam guardados aqui e podem ser reabertos quando quiseres.</p>
        </div>
      </header>
      <div className="project-page-content">
        {error && <p className="error project-panel-error" role="alert">{error}</p>}
        {loading ? (
          <div className="project-panel-loading" role="status"><span className="search-spinner" aria-hidden="true" /><p>A carregar…</p></div>
        ) : archived.length === 0 ? (
          <div className="project-panel-empty project-page-empty"><span><Icon name="inventory_2" /></span><h3>Sem projetos arquivados</h3><p>Quando arquivares um projeto, ele fica aqui e podes reabri-lo quando quiseres.</p></div>
        ) : (
          <ul className="project-archived-list project-page-archived-list">
            {archived.map((item) => (
              <li key={item.id}>
                <span className="project-archived-icon" style={item.color ? { color: item.color } : undefined}><Icon name={item.icon || 'list_alt'} /></span>
                <span className="project-archived-title">{item.title}</span>
                <button type="button" className="project-action" disabled={restoringId !== null} onClick={() => void restore(item.id)}><Icon name="restart_alt" />{restoringId === item.id ? 'A reabrir…' : 'Reabrir'}</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
