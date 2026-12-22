import { useEffect, useState, type FormEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import ProjectHistoryView from './ProjectHistoryView';
import Icon from '../../components/Icon';
import type { Project } from '../../types/project';

const projectIcons = [
  { name: 'list_alt', label: 'Lista' },
  { name: 'rocket_launch', label: 'Lançamento' },
  { name: 'work', label: 'Trabalho' },
  { name: 'home', label: 'Casa' },
  { name: 'school', label: 'Estudo' },
  { name: 'code', label: 'Código' },
  { name: 'design_services', label: 'Design' },
  { name: 'favorite', label: 'Pessoal' },
  { name: 'fitness_center', label: 'Saúde' },
  { name: 'travel_explore', label: 'Viagem' },
  { name: 'menu_book', label: 'Leitura' },
  { name: 'lightbulb', label: 'Ideias' },
  { name: 'shopping_bag', label: 'Compras' },
  { name: 'savings', label: 'Finanças' },
  { name: 'folder', label: 'Geral' },
] as const;

type Details = { id: string; isCompleted: boolean; isArchived: boolean; completedAt: number | null; icon: string | null; color: string | null; notes: string; taskCount: number; doneCount: number; timeSpent: number };
type History = { day: string; ms: number; taskCount: number };
type Mode = 'settings' | 'history' | 'metrics' | 'archived';
type Props = { project: Project | null; initialMode: Mode; onClose: () => void; onChanged: (archivedProjectId?: string) => Promise<void> };

export default function ProjectPanel({ project, initialMode, onClose, onChanged }: Props) {
  const [mode, setMode] = useState(initialMode);
  const [details, setDetails] = useState<Details | null>(null);
  const [history, setHistory] = useState<History[]>([]);
  const [archived, setArchived] = useState<Project[]>([]);
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState('#54a377');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedIcon = icon.trim() || 'list_alt';
  const customIcon = !projectIcons.some((choice) => choice.name === selectedIcon);

  useEffect(() => {
    let active = true;
    setError(null);
    if (mode === 'archived') {
      invoke<Project[]>('list_archived_projects').then((items) => { if (active) setArchived(items); }).catch((cause) => { if (active) setError(String(cause)); });
    } else if (project) {
      Promise.all([invoke<Details>('project_details', { projectId: project.id }), invoke<History[]>('project_history', { projectId: project.id })])
        .then(([next, entries]) => { if (active) { setDetails(next); setHistory(entries); setIcon(next.icon ?? ''); setColor(next.color ?? '#54a377'); setNotes(next.notes); } })
        .catch((cause) => { if (active) setError(String(cause)); });
    }
    return () => { active = false; };
  }, [project?.id, mode]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!project || busy) return;
    setBusy(true); setError(null);
    try {
      const next = await invoke<Details>('update_project_details', { projectId: project.id, icon: icon.trim() || null, color, notes });
      setDetails(next);
      await onChanged();
    } catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  }

  async function changeStatus(isCompleted: boolean, isArchived: boolean, id = project?.id) {
    if (!id || busy) return;
    if (isCompleted && !details?.isCompleted && details && details.taskCount > details.doneCount && !window.confirm(`Há ${details.taskCount - details.doneCount} tarefas por concluir. Marcar o projeto como concluído?`)) return;
    if (isArchived && !window.confirm('Arquivar este projeto? As tarefas ficam guardadas e poderá reabri-lo.')) return;
    setBusy(true); setError(null);
    try {
      const next = await invoke<Details>('set_project_status', { projectId: id, isCompleted, isArchived });
      if (project?.id === id) setDetails(next);
      await onChanged(isArchived ? id : undefined);
      if (mode === 'archived') setArchived(await invoke<Project[]>('list_archived_projects'));
      if (isArchived) onClose();
    } catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  }

  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="project-panel" role="dialog" aria-modal="true" aria-label="Projeto" onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
      <header><h2>{mode === 'archived' ? 'Projetos arquivados' : project?.title ?? 'Projeto'}</h2><button type="button" onClick={onClose} aria-label="Fechar">×</button></header>
      <nav aria-label="Páginas do projeto">
        {project && (['settings', 'history', 'metrics'] as const).map((page) => <button key={page} type="button" className={mode === page ? 'active' : ''} onClick={() => setMode(page)}>{page === 'settings' ? 'Configurações' : page === 'history' ? 'Histórico' : 'Métricas'}</button>)}
        <button type="button" className={mode === 'archived' ? 'active' : ''} onClick={() => setMode('archived')}>Arquivados</button>
      </nav>
      {error && <p className="error" role="alert">{error}</p>}
      {mode === 'archived' ? <div className="project-panel-body">{archived.length === 0 ? <p>Não há projetos arquivados.</p> : archived.map((item) => <div className="project-panel-row" key={item.id}><span>{item.title}</span><button type="button" disabled={busy} onClick={() => void changeStatus(false, false, item.id)}>Reabrir</button></div>)}</div> : !details ? <p className="project-panel-body">A carregar…</p> : mode === 'settings' ? <div className="project-panel-body">
        <form className="project-settings-form" onSubmit={(event) => void save(event)}>
          <div className="project-appearance-preview"><span className="project-appearance-icon" style={{ color }}><Icon name={selectedIcon} /></span><span><strong>{project?.title}</strong><small>Pré-visualização do projeto</small></span></div>
          <fieldset className="project-icon-field"><legend>Ícone</legend><div className="project-icon-options" role="group" aria-label="Escolher ícone do projeto">
            {customIcon && <button type="button" className="selected" aria-pressed="true" aria-label="Ícone atual" title="Ícone atual" disabled={busy}><Icon name={selectedIcon} /><span>Atual</span></button>}
            {projectIcons.map((choice) => <button key={choice.name} type="button" className={selectedIcon === choice.name ? 'selected' : ''} aria-pressed={selectedIcon === choice.name} aria-label={choice.label} title={choice.label} disabled={busy} onClick={() => setIcon(choice.name)}><Icon name={choice.name} /><span>{choice.label}</span></button>)}
          </div></fieldset>
          <details className="project-custom-icon"><summary>Usar outro ícone</summary><label htmlFor="project-custom-icon-name">Nome do Material Symbol<input id="project-custom-icon-name" value={icon} maxLength={80} disabled={busy} onChange={(event) => setIcon(event.target.value)} placeholder="Ex.: public, pets, music_note" autoComplete="off" /></label></details>
          <label className="project-color-field" htmlFor="project-color">Cor principal<input id="project-color" type="color" value={color} disabled={busy} onChange={(event) => setColor(event.target.value)} /></label>
          <label htmlFor="project-notes">Notas<textarea id="project-notes" value={notes} maxLength={20000} disabled={busy} onChange={(event) => setNotes(event.target.value)} rows={4} /></label>
          <div className="project-settings-actions"><button type="submit" disabled={busy}>{busy ? 'A guardar…' : 'Guardar alterações'}</button></div>
        </form>
        <div className="project-panel-status"><p>{details.doneCount} de {details.taskCount} tarefas concluídas</p>{details.isCompleted ? <><p>Projeto concluído{details.completedAt ? ` em ${new Date(details.completedAt).toLocaleDateString('pt-PT')}` : ''}.</p><button type="button" disabled={busy} onClick={() => void changeStatus(false, false)}>Reabrir projeto</button></> : <button type="button" disabled={busy} onClick={() => void changeStatus(true, false)}>Marcar como concluído</button>}<button type="button" disabled={busy} onClick={() => void changeStatus(details.isCompleted, true)}>Arquivar projeto</button></div>
      </div> : <ProjectHistoryView mode={mode} history={history} taskCount={details.taskCount} doneCount={details.doneCount} />}
    </section>
  </div>;
}
