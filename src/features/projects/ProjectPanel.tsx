import { useEffect, useRef, useState, type FormEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import ProjectHistoryView from './ProjectHistoryView';
import Icon from '../../components/Icon';
import ColorField from '../../components/ColorField';
import type { Project } from '../../types/project';

const DEFAULT_PROJECT_COLOR = '#54a377';

const PROJECT_COLOR_PRESETS = [
  { value: '#54a377', label: 'Verde' },
  { value: '#3b82f6', label: 'Azul' },
  { value: '#b967d3', label: 'Roxo' },
  { value: '#e07a3f', label: 'Laranja' },
  { value: '#d6564b', label: 'Vermelho' },
  { value: '#d45a9a', label: 'Rosa' },
  { value: '#b8860b', label: 'Amarelo' },
  { value: '#2a9d9a', label: 'Verde-água' },
] as const;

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
  { name: 'lightbulb', label: 'Notas' },
  { name: 'shopping_bag', label: 'Compras' },
  { name: 'savings', label: 'Finanças' },
  { name: 'folder', label: 'Geral' },
] as const;

type Details = { id: string; isCompleted: boolean; isArchived: boolean; completedAt: number | null; icon: string | null; color: string | null; notes: string; taskCount: number; doneCount: number; timeSpent: number };
type History = { day: string; ms: number; taskCount: number };
export type ProjectPageMode = 'settings' | 'history' | 'metrics';
type Props = { project: Project | null; initialMode: ProjectPageMode; onClose: () => void; onChanged: (archivedProjectId?: string) => Promise<void> };

const pageMeta: Record<ProjectPageMode, { label: string; icon: string; subtitle: string }> = {
  settings: { label: 'Configurações', icon: 'settings', subtitle: 'Aparência, notas e estado do projeto' },
  history: { label: 'Histórico', icon: 'history', subtitle: 'Tempo registado por mês e semana' },
  metrics: { label: 'Métricas', icon: 'insights', subtitle: 'Resumo anual e mapa de atividade' },
};

function normalizeProjectColor(value: string | null | undefined): string {
  const color = value?.trim().toLowerCase();
  return color && /^#[0-9a-f]{6}$/.test(color) ? color : DEFAULT_PROJECT_COLOR;
}

export default function ProjectPanel({ project, initialMode, onClose, onChanged }: Props) {
  const [mode, setMode] = useState<ProjectPageMode>(initialMode);
  const [details, setDetails] = useState<Details | null>(null);
  const [history, setHistory] = useState<History[]>([]);
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState(DEFAULT_PROJECT_COLOR);
  const [colorTouched, setColorTouched] = useState(false);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pageRef = useRef<HTMLElement>(null);
  const selectedIcon = icon.trim() || 'list_alt';
  const customIcon = !projectIcons.some((choice) => choice.name === selectedIcon);
  const meta = pageMeta[mode];
  const progress = details && details.taskCount > 0 ? Math.round((details.doneCount / details.taskCount) * 100) : 0;
  const savedColor = normalizeProjectColor(details?.color);
  const colorDirty = colorTouched && (color !== savedColor || (!details?.color && color === DEFAULT_PROJECT_COLOR));
  const isDirty = !!details && (
    (icon.trim() || null) !== (details.icon ?? null)
    || notes !== details.notes
    || colorDirty
  );

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => pageRef.current?.querySelector<HTMLButtonElement>('.project-page-back')?.focus());
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);

  useEffect(() => {
    let active = true;
    setError(null);
    setLoading(true);
    if (project) {
      Promise.all([invoke<Details>('project_details', { projectId: project.id }), invoke<History[]>('project_history', { projectId: project.id })])
        .then(([next, entries]) => {
          if (!active) return;
          setDetails(next);
          setHistory(entries);
          setIcon(next.icon ?? '');
          setColor(normalizeProjectColor(next.color));
          setColorTouched(false);
          setNotes(next.notes);
        })
        .catch((cause) => { if (active) setError(String(cause)); })
        .finally(() => { if (active) setLoading(false); });
    } else {
      setDetails(null);
      setHistory([]);
      setLoading(false);
    }
    return () => { active = false; };
  }, [project?.id, mode]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!project || busy || !isDirty) return;
    setBusy(true);
    setError(null);
    try {
      const colorToSave = details?.color === null && !colorTouched ? null : color;
      const next = await invoke<Details>('update_project_details', { projectId: project.id, icon: icon.trim() || null, color: colorToSave, notes });
      setDetails(next);
      setColorTouched(false);
      await onChanged();
    } catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  }

  async function changeStatus(isCompleted: boolean, isArchived: boolean, id = project?.id) {
    if (!id || busy) return;
    if (isCompleted && !details?.isCompleted && details && details.taskCount > details.doneCount && !window.confirm(`Há ${details.taskCount - details.doneCount} tarefas por concluir. Marcar o projeto como concluído?`)) return;
    if (isArchived && !window.confirm('Arquivar este projeto? As tarefas ficam guardadas e poderá reabri-lo.')) return;
    setBusy(true);
    setError(null);
    try {
      const next = await invoke<Details>('set_project_status', { projectId: id, isCompleted, isArchived });
      if (project?.id === id) setDetails(next);
      await onChanged(isArchived ? id : undefined);
      if (isArchived) onClose();
    } catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  }

  return (
    <section ref={pageRef} className="project-panel project-page" aria-labelledby="project-panel-title">
      <div className="project-page-topbar">
        <button type="button" className="project-page-back" onClick={onClose}><Icon name="arrow_back" />Voltar ao projeto</button>
      </div>

      <header className="project-panel-header">
        <div className="project-panel-heading">
          <span className="project-panel-heading-icon" style={{ color }}>
            <Icon name={selectedIcon} />
          </span>
          <div>
            <span className="project-panel-eyebrow">Projeto</span>
            <h2 id="project-panel-title">{project?.title ?? 'Projeto'}</h2>
            <p>{meta.subtitle}</p>
          </div>
        </div>
      </header>

      <nav className="project-panel-tabs" aria-label="Páginas do projeto">
        {(['settings', 'history', 'metrics'] as const).map((page) => (
          <button key={page} type="button" className={mode === page ? 'active' : ''} aria-current={mode === page ? 'page' : undefined} onClick={() => setMode(page)}>
            <Icon name={pageMeta[page].icon} />{pageMeta[page].label}
          </button>
        ))}
      </nav>

      <div className="project-panel-content">
        {error && <p className="error project-panel-error" role="alert">{error}</p>}
        {loading ? (
          <div className="project-panel-loading" role="status"><span className="search-spinner" aria-hidden="true" /><p>A carregar…</p></div>
        ) : !details ? (
          <div className="project-panel-loading" role="status"><span className="search-spinner" aria-hidden="true" /><p>A carregar…</p></div>
        ) : mode === 'settings' ? (
          <div className="project-panel-body project-settings-view">
            <form className="project-settings-form" onSubmit={(event) => void save(event)}>
              <section className="project-panel-card project-appearance-card">
                <div className="project-card-heading">
                  <span className="project-card-icon"><Icon name="palette" /></span>
                  <div><h3>Aparência</h3><p>Ícone e cor que identificam o projeto na navegação.</p></div>
                </div>
                <div className="project-appearance-preview" style={{ borderColor: `color-mix(in srgb, ${color} 30%, var(--line))` }}>
                  <span className="project-appearance-icon" style={{ color, background: `color-mix(in srgb, ${color} 14%, var(--theme-input))`, borderColor: `color-mix(in srgb, ${color} 34%, var(--line))` }}><Icon name={selectedIcon} /></span>
                  <span className="project-appearance-text"><strong>{project?.title}</strong><small>Pré-visualização do projeto</small></span>
                  <span className={details.isCompleted ? 'project-appearance-badge is-done' : 'project-appearance-badge'}>{details.isCompleted ? 'Concluído' : 'Em progresso'}</span>
                </div>
                <fieldset className="project-icon-field">
                  <legend>Ícone</legend>
                  <div className="project-icon-options" role="group" aria-label="Escolher ícone do projeto">
                    {customIcon && <button type="button" className="selected" aria-pressed="true" aria-label="Ícone atual" title="Ícone atual" disabled={busy}><Icon name={selectedIcon} /><span>Atual</span></button>}
                    {projectIcons.map((choice) => <button key={choice.name} type="button" className={selectedIcon === choice.name ? 'selected' : ''} aria-pressed={selectedIcon === choice.name} aria-label={choice.label} title={choice.label} disabled={busy} onClick={() => setIcon(choice.name)}><Icon name={choice.name} /><span>{choice.label}</span></button>)}
                  </div>
                </fieldset>
                <details className="project-custom-icon">
                  <summary><Icon name="search" />Escolher outro ícone</summary>
                  <label htmlFor="project-custom-icon-name">
                    <span>Nome do Material Symbol</span>
                    <input id="project-custom-icon-name" value={icon} maxLength={80} disabled={busy} onChange={(event) => setIcon(event.target.value)} placeholder="Ex.: public, pets, music_note" autoComplete="off" />
                    <small>Aceita qualquer ícone do Material Symbols.</small>
                  </label>
                </details>
                <ColorField
                  id="project-color"
                  label="Cor principal"
                  value={color}
                  presets={PROJECT_COLOR_PRESETS}
                  onChange={(value) => { setColor(value); setColorTouched(true); }}
                  disabled={busy}
                />
              </section>
              <section className="project-panel-card project-notes-card">
                <div className="project-card-heading">
                  <span className="project-card-icon"><Icon name="notes" /></span>
                  <div><h3>Notas</h3><p>Contexto e lembretes guardados só neste projeto.</p></div>
                </div>
                <label htmlFor="project-notes" className="visually-hidden">Notas do projeto</label>
                <textarea id="project-notes" value={notes} maxLength={20000} disabled={busy} onChange={(event) => setNotes(event.target.value)} rows={4} placeholder="Escreve notas úteis sobre este projeto…" />
              </section>
              <div className="project-settings-footer">
                <span className={isDirty ? 'project-settings-status is-dirty' : 'project-settings-status'} role="status">
                  <Icon name={isDirty ? 'edit' : 'check_circle'} />{isDirty ? 'Alterações por guardar' : 'Tudo guardado'}
                </span>
                <div className="project-settings-actions">
                  <button type="submit" className="project-action is-primary" disabled={busy || !isDirty}>{busy ? 'A guardar…' : 'Guardar alterações'}</button>
                </div>
              </div>
            </form>

            <section className="project-panel-card project-status-card">
              <div className="project-card-heading">
                <span className="project-card-icon"><Icon name="flag" /></span>
                <div><h3>Estado do projeto</h3><p>Avanço com base nas tarefas concluídas.</p></div>
              </div>
              <div className="project-status-summary">
                <div className="project-status-progress"><span style={{ width: `${progress}%` }} /></div>
                <div className="project-status-meta">
                  <p><strong>{details.doneCount}</strong> de <strong>{details.taskCount}</strong> tarefas concluídas</p>
                  <span className="project-status-percent">{progress}%</span>
                </div>
                {details.timeSpent > 0 && <p className="project-status-time"><Icon name="timer" />{Math.round(details.timeSpent / 60000)} min registados</p>}
              </div>
              {details.isCompleted && <p className="project-status-note">Projeto concluído{details.completedAt ? ` em ${new Date(details.completedAt).toLocaleDateString('pt-PT')}` : ''}.</p>}
              <div className="project-status-actions">
                {details.isCompleted ? (
                  <button type="button" className="project-action" disabled={busy} onClick={() => void changeStatus(false, false)}><Icon name="restart_alt" />Reabrir projeto</button>
                ) : (
                  <button type="button" className="project-action" disabled={busy} onClick={() => void changeStatus(true, false)}><Icon name="task_alt" />Marcar como concluído</button>
                )}
                <button type="button" className="project-action is-quiet-danger" disabled={busy} onClick={() => void changeStatus(details.isCompleted, true)}><Icon name="inventory_2" />Arquivar projeto</button>
              </div>
            </section>
          </div>
        ) : (
          <ProjectHistoryView mode={mode} history={history} taskCount={details.taskCount} doneCount={details.doneCount} />
        )}
      </div>
    </section>
  );
}
