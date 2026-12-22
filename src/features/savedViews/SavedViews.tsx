import { useEffect, useMemo, useState, type DragEvent, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Icon from '../../components/Icon';
import TaskSortControl from '../tasks/TaskSortControl';
import { sortTasks, type TaskSort } from '../tasks/taskSort';
import { prepareCompletionSound, playCompletionSound } from '../tasks/completionSound';
import { matchesSavedViewCriteria, visibleSavedViewTasks } from './savedViewFilters';
import { kanbanTemplate, matrixTemplate, newSavedViewSection, templateTagName, type SavedViewTemplate } from './savedViewTemplates';
import type { Project } from '../../types/project';
import { INBOX_PROJECT_ID } from '../../types/project';
import type { SavedView, SavedViewSection } from '../../types/savedView';
import type { Tag } from '../../types/tag';
import type { Task } from '../../types/task';
import { setDraggedTask } from '../schedule/taskDrag';

type EditorProps = {
  view: SavedView | null;
  tags: Tag[];
  projects: Project[];
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onDelete: () => void;
  onSave: (title: string, layout: SavedView['layout'], cols: number, sections: SavedViewSection[]) => void;
};

export function SavedViewEditor({ view, tags, projects, saving, error, onClose, onDelete, onSave }: EditorProps) {
  const [title, setTitle] = useState(view?.title ?? '');
  const [layout, setLayout] = useState<SavedView['layout']>(view?.layout ?? 'list');
  const [cols, setCols] = useState(view?.cols ?? 3);
  const [sections, setSections] = useState<SavedViewSection[]>(() => view?.sections.map((section) => ({
    ...section, includedTagIds: [...section.includedTagIds], excludedTagIds: [...section.excludedTagIds],
  })) ?? [newSavedViewSection()]);
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(sections[0]?.id ?? null);
  const [customizing, setCustomizing] = useState(Boolean(view));
  const [starter, setStarter] = useState<'list' | 'kanban' | 'matrix'>('list');
  const isMatrix = layout === 'board' && cols === 2;
  const isPage = view !== null;
  const firstProjectIds = sections[0]?.projectIds ?? [];
  const sharedProjectId = firstProjectIds.length <= 1 && sections.every((section) => section.projectIds.length === firstProjectIds.length && section.projectIds.every((id) => firstProjectIds.includes(id)))
    ? firstProjectIds[0] ?? '' : '__per_section__';

  function updateSection(id: string, change: (section: SavedViewSection) => SavedViewSection) {
    setSections((current) => current.map((section) => section.id === id ? change(section) : section));
  }

  function applyTemplate(template: SavedViewTemplate, choice: 'kanban' | 'matrix') {
    setTitle((current) => !current.trim() || current === 'Kanban' || current === 'Matriz de Eisenhower' ? template.title : current);
    setLayout('board');
    setCols(template.cols);
    setSections(template.sections.map((section) => ({ ...section, projectIds: sharedProjectId && sharedProjectId !== '__per_section__' ? [sharedProjectId] : [] })));
    setExpandedSectionId(template.sections[0]?.id ?? null);
    setStarter(choice);
  }

  function chooseList() {
    setTitle((current) => current === 'Kanban' || current === 'Matriz de Eisenhower' ? '' : current);
    setLayout('list');
    setCols(3);
    const section = newSavedViewSection();
    setSections([{ ...section, projectIds: sharedProjectId && sharedProjectId !== '__per_section__' ? [sharedProjectId] : [] }]);
    setExpandedSectionId(section.id);
    setStarter('list');
  }

  function moveSection(id: string, offset: -1 | 1) {
    setSections((current) => {
      const index = current.findIndex((section) => section.id === id);
      const target = index + offset;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
  }

  function addSection() {
    if (saving || isMatrix || sections.length >= 20) return;
    const added = newSavedViewSection(`Secção ${sections.length + 1}`);
    setSections((current) => [...current, added]);
    setExpandedSectionId(added.id);
  }

  function removeSection(sectionId: string) {
    if (saving || sections.length <= 1) return;
    setSections((current) => current.filter((section) => section.id !== sectionId));
    setExpandedSectionId((current) => current === sectionId ? null : current);
  }

  function cycleTag(sectionId: string, tagId: string) {
    updateSection(sectionId, (section) => {
      const required = section.includedTagIds.includes(tagId);
      const excluded = section.excludedTagIds.includes(tagId);
      return {
        ...section,
        includedTagIds: required ? section.includedTagIds.filter((id) => id !== tagId) : excluded ? section.includedTagIds : [...section.includedTagIds, tagId],
        excludedTagIds: required ? [...section.excludedTagIds, tagId] : excluded ? section.excludedTagIds.filter((id) => id !== tagId) : section.excludedTagIds,
      };
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || sections.some((section) => !section.title.trim())) return;
    onSave(title.trim(), layout, cols, sections.map((section) => ({ ...section, title: section.title.trim() })));
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape' && !saving) onClose();
  }

  const layoutAndSections = (
    <div className="saved-view-editor-config">
      <section className="saved-view-editor-card">
        <div className="saved-view-editor-card-head">
          <span className="saved-view-editor-card-icon"><Icon name="tune" /></span>
          <div>
            <h3>Disposição</h3>
            <p>Escolhe como as tarefas desta vista são apresentadas.</p>
          </div>
        </div>
        <div className="view-layout-row">
          <span>Modo</span>
          <div role="group" aria-label="Disposição da vista">
            <button type="button" className={layout === 'list' ? 'selected' : ''} aria-pressed={layout === 'list'} disabled={saving} onClick={() => setLayout('list')}><Icon name="view_list" />Lista</button>
            <button type="button" className={layout === 'board' ? 'selected' : ''} aria-pressed={layout === 'board'} disabled={saving} onClick={() => setLayout('board')}><Icon name="view_kanban" />Quadro</button>
          </div>
        </div>
      </section>

      <section className="saved-view-editor-card saved-view-sections-card">
        <div className="view-section-head">
          <div className="saved-view-editor-card-head">
            <span className="saved-view-editor-card-icon"><Icon name={layout === 'board' ? 'view_kanban' : 'view_list'} /></span>
            <div>
              <h3>{layout === 'board' ? 'Colunas' : 'Secções'} <span className="view-section-count">{sections.length}</span></h3>
              <p>{layout === 'board' ? (isMatrix ? 'A Matriz de Eisenhower usa 4 quadrantes fixos.' : 'Cada coluna tem filtros próprios e aparece por ordem.') : 'Cada secção tem filtros próprios e aparece por ordem.'}</p>
            </div>
          </div>
          <button
            type="button"
            className="saved-view-add-section"
            disabled={saving || sections.length >= 20 || isMatrix}
            title={isMatrix ? 'A Matriz de Eisenhower tem 4 quadrantes fixos.' : undefined}
            onClick={addSection}
          >
            <Icon name="view_column" />Adicionar {layout === 'board' ? 'coluna' : 'secção'}
          </button>
        </div>

        <div className="saved-view-editor-sections">
          {sections.map((section, index) => (
            <div className={`view-section-preview${expandedSectionId === section.id ? ' expanded' : ''}`} key={section.id}>
              {expandedSectionId === section.id ? (
                <div className="saved-view-section-top">
                  <span className="saved-view-section-index" aria-hidden="true">{index + 1}</span>
                  <label className="visually-hidden" htmlFor={`section-${section.id}`}>Nome da secção {index + 1}</label>
                  <input
                    id={`section-${section.id}`}
                    value={section.title}
                    maxLength={120}
                    disabled={saving}
                    onChange={(event) => updateSection(section.id, (current) => ({ ...current, title: event.target.value }))}
                  />
                  <div className="saved-view-section-actions">
                    <button type="button" disabled={saving || index === 0} aria-label={`Mover ${section.title} para cima`} title="Mover para cima" onClick={() => moveSection(section.id, -1)}><Icon name="arrow_upward" /></button>
                    <button type="button" disabled={saving || index === sections.length - 1} aria-label={`Mover ${section.title} para baixo`} title="Mover para baixo" onClick={() => moveSection(section.id, 1)}><Icon name="arrow_downward" /></button>
                    <button type="button" disabled={saving || sections.length === 1} aria-label={`Remover ${section.title}`} title="Remover secção" onClick={() => removeSection(section.id)}><Icon name="delete" /></button>
                    <button type="button" aria-label={`Recolher ${section.title}`} aria-expanded="true" onClick={() => setExpandedSectionId(null)}><Icon name="expand_less" /></button>
                  </div>
                </div>
              ) : (
                <div className="saved-view-section-top saved-view-section-closed">
                  <span className="saved-view-section-index" aria-hidden="true">{index + 1}</span>
                  <button type="button" className="saved-view-section-collapsed" aria-expanded="false" onClick={() => setExpandedSectionId(section.id)}>
                    <strong>{section.title || `Secção ${index + 1}`}</strong>
                    <Icon name="expand_more" />
                  </button>
                  <div className="saved-view-section-actions">
                    <button type="button" disabled={saving || index === 0} aria-label={`Mover ${section.title} para cima`} title="Mover para cima" onClick={() => moveSection(section.id, -1)}><Icon name="arrow_upward" /></button>
                    <button type="button" disabled={saving || index === sections.length - 1} aria-label={`Mover ${section.title} para baixo`} title="Mover para baixo" onClick={() => moveSection(section.id, 1)}><Icon name="arrow_downward" /></button>
                  </div>
                </div>
              )}

              {expandedSectionId === section.id && (
                <div className="saved-view-section-body">
                  <div className="saved-view-rule-group">
                    <span className="saved-view-rule-label">Projetos</span>
                    <div className="saved-view-chip-row" role="group" aria-label="Projetos filtrados nesta secção">
                      <button type="button" className={`saved-view-chip${section.projectIds.length === 0 ? ' selected' : ''}`} aria-pressed={section.projectIds.length === 0} disabled={saving} onClick={() => updateSection(section.id, (current) => ({ ...current, projectIds: [] }))}>Todos</button>
                      {projects.map((project) => {
                        const selected = section.projectIds.includes(project.id);
                        return <button key={project.id} type="button" className={`saved-view-chip${selected ? ' selected' : ''}`} aria-pressed={selected} disabled={saving} onClick={() => updateSection(section.id, (current) => ({ ...current, projectIds: selected ? current.projectIds.filter((id) => id !== project.id) : [...current.projectIds, project.id] }))}>{project.title}</button>;
                      })}
                      {section.projectIds.filter((id) => !projects.some((project) => project.id === id)).map((id) => <span key={`missing-project-${id}`} className="saved-view-chip missing">Projeto removido</span>)}
                    </div>
                  </div>
                  <div className="saved-view-rule-group">
                    <span className="saved-view-rule-label">Etiquetas</span>
                    {tags.length === 0 && section.includedTagIds.length === 0 && section.excludedTagIds.length === 0 ? (
                      <p className="saved-view-rule-hint">Cria etiquetas para filtrar as tarefas desta secção.</p>
                    ) : (
                      <div className="saved-view-chip-row" role="group" aria-label="Etiquetas filtradas nesta secção">
                        {tags.map((tag) => {
                          const mode = section.includedTagIds.includes(tag.id) ? 'required' : section.excludedTagIds.includes(tag.id) ? 'excluded' : 'neutral';
                          return <button key={tag.id} type="button" className={`saved-view-tag-rule ${mode}`} aria-pressed={mode !== 'neutral'} onClick={() => cycleTag(section.id, tag.id)} title="Clique para alternar: sem filtro, obrigatória, excluída"><Icon name={mode === 'required' ? 'check' : mode === 'excluded' ? 'block' : 'add'} />{tag.title}</button>;
                        })}
                        {[...new Set([...section.includedTagIds, ...section.excludedTagIds])].filter((id) => !tags.some((tag) => tag.id === id)).map((id) => <span key={`missing-tag-${id}`} className="saved-view-chip missing">{templateTagName(id) ?? 'Etiqueta removida'} em falta</span>)}
                      </div>
                    )}
                  </div>
                  <div className="saved-view-rule-group">
                    <span className="saved-view-rule-label">Outras</span>
                    <div className="saved-view-chip-row">
                      <button type="button" className={`saved-view-chip${section.isParentTasksOnly ? ' selected' : ''}`} aria-pressed={section.isParentTasksOnly} disabled={saving} onClick={() => updateSection(section.id, (current) => ({ ...current, isParentTasksOnly: !current.isParentTasksOnly }))}>Apenas tarefas principais</button>
                    </div>
                  </div>
                  <details className="saved-view-extra-rules">
                    <summary>Mais filtros</summary>
                    <div className="saved-view-filter-grid">
                      <label>Estado<select value={section.taskDoneState} disabled={saving} onChange={(event) => updateSection(section.id, (current) => ({ ...current, taskDoneState: event.target.value as SavedViewSection['taskDoneState'] }))}><option value="all">Todas</option><option value="open">Por concluir</option><option value="done">Concluídas</option></select></label>
                      <label>Agendamento<select value={section.scheduledState} disabled={saving} onChange={(event) => updateSection(section.id, (current) => ({ ...current, scheduledState: event.target.value as SavedViewSection['scheduledState'] }))}><option value="all">Todas</option><option value="scheduled">Agendadas</option><option value="unscheduled">Sem data</option></select></label>
                      <label>Backlog<select value={section.backlogState} disabled={saving} onChange={(event) => updateSection(section.id, (current) => ({ ...current, backlogState: event.target.value as SavedViewSection['backlogState'] }))}><option value="all">Todas</option><option value="normal">Tarefas normais</option><option value="backlog">Só backlog</option></select></label>
                    </div>
                  </details>
                  <div className="saved-view-sort-rule">
                    <span>Ordenação</span>
                    <button type="button" disabled title="Arrasta os cartões no Quadro para alterar a ordem"><Icon name="swap_vert" />Manual</button>
                    <small>{section.assignedTaskIds.length} tarefas colocadas</small>
                  </div>
                </div>
              )}
              {expandedSectionId !== section.id && (
                <p className="saved-view-section-summary">
                  {section.projectIds.length ? `Projetos: ${section.projectIds.map((id) => projects.find((project) => project.id === id)?.title ?? 'projeto em falta').join(', ')}` : 'Todos os projetos'}
                  {section.includedTagIds.length ? ` · Tags obrigatórias: ${section.includedTagIds.length}` : ''}
                  {section.excludedTagIds.length ? ` · Tags excluídas: ${section.excludedTagIds.length}` : ''}
                  {section.isParentTasksOnly ? ' · Apenas tarefas principais' : ''}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );

  const actions = (
    <>
      {view && <button type="button" className="saved-view-delete" disabled={saving} onClick={onDelete}><Icon name="delete" />Excluir vista</button>}
      <button type="button" className="secondary" disabled={saving} onClick={onClose}>Cancelar</button>
      <button type="submit" className="primary" disabled={saving || !title.trim() || sections.some((section) => !section.title.trim())}>
        <Icon name="save" />{saving ? 'A guardar…' : view ? 'Guardar alterações' : 'Criar vista'}
      </button>
    </>
  );

  if (isPage) {
    return (
      <form className="saved-view-editor saved-view-config-page" aria-labelledby="saved-view-editor-title" onSubmit={submit} onKeyDown={handleKeyDown}>
        <h2 id="saved-view-editor-title" className="visually-hidden">Configurações da vista</h2>
        <div className="project-page-topbar">
          <button type="button" className="project-page-back" disabled={saving} onClick={onClose}><Icon name="arrow_back" />Voltar à vista</button>
        </div>
        <header className="saved-view-config-header">
          <span className="saved-view-config-icon"><Icon name={layout === 'board' ? 'view_kanban' : 'view_list'} /></span>
          <div className="saved-view-config-heading">
            <span className="project-panel-eyebrow">Vista</span>
            <label className="visually-hidden" htmlFor="saved-view-title">Nome da vista</label>
            <input id="saved-view-title" autoFocus value={title} maxLength={120} disabled={saving} onChange={(event) => setTitle(event.target.value)} placeholder="Nome da vista" />
            <p>Configura a disposição, as colunas e os filtros desta vista.</p>
          </div>
        </header>
        <div className="saved-view-config-content">{layoutAndSections}</div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="saved-view-config-actions dialog-actions">{actions}</div>
      </form>
    );
  }

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) onClose(); }}>
      <form className="confirm-dialog create-view-dialog saved-view-editor" role="dialog" aria-modal="true" aria-labelledby="saved-view-editor-title" onSubmit={submit} onKeyDown={handleKeyDown}>
        <div className="saved-view-editor-dialog-head">
          <span className="saved-view-editor-dialog-icon"><Icon name="view_kanban" /></span>
          <div className="saved-view-create-intro">
            <h2 id="saved-view-editor-title">Nova vista</h2>
            <p>Escolhe uma estrutura para começar. Podes ajustar as secções e os filtros antes de guardar.</p>
          </div>
          <button type="button" className="saved-view-editor-close" disabled={saving} onClick={onClose} aria-label="Fechar" title="Fechar"><Icon name="close" /></button>
        </div>
        <div className="saved-view-create-main">
          <fieldset className="saved-view-starters">
            <legend>Começar com</legend>
            <div className="saved-view-starter-grid">
              <button type="button" className={starter === 'list' ? 'selected' : ''} aria-pressed={starter === 'list'} disabled={saving} onClick={chooseList}><Icon name="view_list" /><strong>Lista simples</strong><small>Reúne tarefas numa secção.</small></button>
              <button type="button" className={starter === 'kanban' ? 'selected' : ''} aria-pressed={starter === 'kanban'} disabled={saving} onClick={() => applyTemplate(kanbanTemplate(tags), 'kanban')}><Icon name="view_kanban" /><strong>Kanban</strong><small>A fazer, em progresso e concluído.</small></button>
              <button type="button" className={starter === 'matrix' ? 'selected' : ''} aria-pressed={starter === 'matrix'} disabled={saving} onClick={() => applyTemplate(matrixTemplate(tags), 'matrix')}><Icon name="grid_view" /><strong>Matriz 2×2</strong><small>Organiza por urgência e importância.</small></button>
            </div>
            {customizing && <p className="saved-view-starter-note">Trocar de modelo repõe as secções e os filtros personalizados.</p>}
          </fieldset>
          <label className="saved-view-create-project" htmlFor="saved-view-project">Projeto
            <span className="saved-view-create-project-control">
              <select id="saved-view-project" value={sharedProjectId} disabled={saving} onChange={(event) => { const projectId = event.target.value; setSections((current) => current.map((section) => ({ ...section, projectIds: projectId ? [projectId] : [] }))); }}>
                <option value="">Todos os projetos</option>
                {sharedProjectId === '__per_section__' && <option value="__per_section__" disabled>Definido por secção</option>}
                {sharedProjectId && sharedProjectId !== '__per_section__' && !projects.some((project) => project.id === sharedProjectId) && <option value={sharedProjectId} disabled>Projeto removido</option>}
                {projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
              </select>
              <Icon name="expand_more" />
            </span>
            <small>A escolha aplica-se a todas as secções.</small>
          </label>
          <label className="saved-view-create-name" htmlFor="saved-view-title">Nome da vista
            <input id="saved-view-title" autoFocus value={title} maxLength={120} disabled={saving} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Trabalho da semana" />
          </label>
          <div className="saved-view-create-customize">
            <div>
              <strong>{layout === 'board' ? `${sections.length} ${sections.length === 1 ? 'coluna' : 'colunas'} · Quadro` : `${sections.length} ${sections.length === 1 ? 'secção' : 'secções'} · Lista`}</strong>
              <span>{sections.map((section) => section.title).join(' · ')}</span>
            </div>
            <button type="button" aria-expanded={customizing} aria-controls="saved-view-advanced" onClick={() => setCustomizing((current) => !current)}><Icon name={customizing ? 'expand_less' : 'tune'} />{customizing ? 'Ocultar opções' : 'Personalizar'}</button>
          </div>
        </div>
        <div id="saved-view-advanced" className={customizing ? 'saved-view-advanced' : 'saved-view-advanced hidden'}>
          {layoutAndSections}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions saved-view-editor-actions">{actions}</div>
      </form>
    </div>
  );
}

function cardDateLabel(task: Task, todayDay: string): string | null {
  if (!task.dueDay) return null;
  if (task.dueDay === todayDay) return 'Hoje';
  return `${task.dueDay.slice(8, 10)}/${task.dueDay.slice(5, 7)}`;
}

type PageProps = {
  view: SavedView;
  projects: Project[];
  tags: Tag[];
  refreshKey: number;
  todayDay: string;
  completionSoundEnabled: boolean;
  sort: TaskSort;
  onSortChange: (sort: TaskSort) => void;
  onOpenTask: (task: Task) => void;
  onViewChange: (view: SavedView) => void;
  onCreateTag: (missingTagId: string) => void;
  onTasksChanged: () => void;
};

export function SavedViewPage({ view, projects, tags, refreshKey, todayDay, completionSoundEnabled, sort, onSortChange, onOpenTask, onViewChange, onCreateTag, onTasksChanged }: PageProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{ taskId: string; sectionId: string } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ taskId: string; after: boolean } | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [addingSectionId, setAddingSectionId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftProjectId, setDraftProjectId] = useState(INBOX_PROJECT_ID);
  const [creating, setCreating] = useState(false);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all(projects.map((project) => invoke<Task[]>('list_tasks', { projectId: project.id })))
      .then((groups) => { if (active) setTasks(groups.flat()); })
      .catch((cause: unknown) => { if (active) setError(String(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projects, refreshKey]);
  const projectTitles = useMemo(() => new Map(projects.map((project) => [project.id, project.title])), [projects]);
  const knownTags = useMemo(() => new Set(tags.map((tag) => tag.id)), [tags]);
  const missingTagIds = useMemo(() => [...new Set(view.sections.flatMap((section) => [...section.includedTagIds, ...section.excludedTagIds]))].filter((id) => !knownTags.has(id)), [view.sections, knownTags]);
  const knownProjects = useMemo(() => new Set(projects.map((project) => project.id)), [projects]);
  const manualOwners = useMemo(() => new Map(view.sections.flatMap((section) => section.assignedTaskIds.map((id) => [id, section.id] as const))), [view.sections]);
  const visibleTasks = (section: SavedViewSection) => visibleSavedViewTasks(tasks, section, manualOwners);
  const projectChoices = (section: SavedViewSection) => projects.filter((project) => (section.projectIds.length === 0 || section.projectIds.includes(project.id)) && (section.backlogState !== 'backlog' || project.isEnableBacklog));
  function openAdd(section: SavedViewSection) {
    const choices = projectChoices(section);
    setAddingSectionId(section.id);
    setDraftTitle('');
    setDraftProjectId(choices.find((project) => project.id === INBOX_PROJECT_ID)?.id ?? choices[0]?.id ?? '');
    setMoveError(null);
  }
  async function createTask(event: FormEvent<HTMLFormElement>, section: SavedViewSection) {
    event.preventDefault();
    if (!draftTitle.trim() || !draftProjectId || creating) return;
    setCreating(true);
    setMoveError(null);
    try {
      const result = await invoke<{ view: SavedView; task: Task }>('create_view_task', { viewId: view.id, sectionId: section.id, title: draftTitle.trim(), projectId: draftProjectId, day: todayDay });
      setTasks((current) => [...current, result.task]);
      onViewChange(result.view);
      onTasksChanged();
      setAddingSectionId(null);
      setDraftTitle('');
    } catch (cause) {
      setMoveError(String(cause));
    } finally {
      setCreating(false);
    }
  }
  async function toggleDone(task: Task) {
    if (updatingTaskId) return;
    setUpdatingTaskId(task.id);
    setMoveError(null);
    if (!task.isDone && completionSoundEnabled) prepareCompletionSound();
    try {
      const result = await invoke<{ view: SavedView; task: Task }>('set_view_task_done', { viewId: view.id, taskId: task.id, isDone: !task.isDone, completionDay: todayDay });
      if (!task.isDone && result.task.isDone && completionSoundEnabled) playCompletionSound();
      setTasks((current) => current.map((item) => item.id === task.id ? result.task : item));
      onViewChange(result.view);
      onTasksChanged();
    } catch (cause) {
      setMoveError(String(cause));
    } finally {
      setUpdatingTaskId(null);
    }
  }
  async function dropTask(event: DragEvent<HTMLDivElement>, destination: SavedViewSection) {
    event.preventDefault();
    setDropTarget(null);
    setDropHint(null);
    const moving = dragging;
    setDragging(null);
    if (!moving) return;
    const task = tasks.find((item) => item.id === moving.taskId);
    const source = view.sections.find((item) => item.id === moving.sectionId);
    if (!task || !source) return;
    if (destination.isParentTasksOnly && task.parentId !== null) {
      setMoveError('Esta coluna aceita apenas tarefas principais.');
      return;
    }
    if ([...destination.includedTagIds, ...destination.excludedTagIds].some((id) => !knownTags.has(id))) {
      setMoveError('A coluna de destino tem etiquetas que já não existem.');
      return;
    }
    const ordered = visibleTasks(destination).map((item) => item.id).filter((id) => id !== task.id);
    const element = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-task-id]') : null;
    const anchor = element?.dataset.taskId;
    if (moving.sectionId === destination.id && anchor === task.id) return;
    const anchorIndex = anchor ? ordered.indexOf(anchor) : -1;
    const after = element ? event.clientY > element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2 : true;
    ordered.splice(anchorIndex < 0 ? ordered.length : anchorIndex + Number(after), 0, task.id);
    const tagIds = new Set(task.tags.map((tag) => tag.id));
    destination.includedTagIds.forEach((id) => tagIds.add(id));
    destination.excludedTagIds.forEach((id) => tagIds.delete(id));
    const targetDone = destination.taskDoneState === 'done' ? true : destination.taskDoneState === 'open' ? false : task.isDone;
    const moved = { ...task, isDone: targetDone, tags: tags.filter((tag) => tagIds.has(tag.id)) };
    const changeTags = moving.sectionId !== destination.id && matchesSavedViewCriteria(moved, destination) && !matchesSavedViewCriteria(moved, source);
    setMoveError(null);
    if (!task.isDone && targetDone && completionSoundEnabled) prepareCompletionSound();
    try {
      const result = await invoke<{ view: SavedView; task: Task }>('move_view_task', { viewId: view.id, taskId: task.id, sectionId: destination.id, taskOrder: ordered, tagIds: changeTags ? [...tagIds] : null, isDone: targetDone !== task.isDone ? targetDone : null, completionDay: todayDay });
      if (!task.isDone && result.task.isDone && completionSoundEnabled) playCompletionSound();
      setTasks((current) => current.map((item) => item.id === task.id ? result.task : item));
      onViewChange(result.view);
      onTasksChanged();
    } catch (cause) {
      setMoveError(String(cause));
    }
  }
  return <section className={view.layout === 'board' ? `saved-view-page board${view.cols === 2 && view.sections.length === 4 ? ' matrix' : ''}` : 'saved-view-page list'} aria-label={view.title}>
    <div className="saved-view-toolbar">
      <TaskSortControl id={`saved-view-sort-${view.id}`} sort={sort} onChange={onSortChange} />
    </div>
    {missingTagIds.length > 0 && <div className="saved-view-warning" role="status"><Icon name="label" /><span>Etiquetas em falta: {missingTagIds.map((id) => templateTagName(id) ?? 'etiqueta removida').join(', ')}. Cria-as para completar os filtros desta vista.</span><button type="button" onClick={() => onCreateTag(missingTagIds[0])}>Criar {templateTagName(missingTagIds[0]) ?? 'etiqueta'}</button></div>}
    {loading && <p role="status" className="search-message saved-view-loading"><span className="dialog-spinner" aria-hidden="true" />A carregar tarefas…</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {moveError && <p role="alert" className="saved-view-missing">{moveError}</p>}
    {!loading && !error && <div className="saved-view-panels">{view.sections.map((section) => {
      const missingProjects = section.projectIds.filter((id) => !knownProjects.has(id));
      const choices = projectChoices(section);
      const visible = sortTasks(visibleTasks(section), sort);
      return <div className={`saved-view-panel${dropTarget === section.id ? ' drop-target' : ''}`} key={section.id} onDragOver={view.layout === 'board' && dragging ? (event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; if (dropTarget !== section.id) setDropTarget(section.id); const card = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-task-id]') : null; const taskId = card?.dataset.taskId; const after = card ? event.clientY > card.getBoundingClientRect().top + card.getBoundingClientRect().height / 2 : true; setDropHint((current) => current && current.taskId === taskId && current.after === after ? current : taskId ? { taskId, after } : null); } : undefined} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) { setDropTarget(null); setDropHint(null); } }} onDrop={(event) => void dropTask(event, section)}>
        <h2><span>{section.title}</span><span className="saved-view-panel-actions">{visible.length > 0 && <small><Icon name="task_alt" />{visible.length}</small>}<button type="button" className="saved-view-panel-add" aria-label={`Adicionar tarefa a ${section.title}`} title={choices.length === 0 ? 'Sem projeto disponível para esta secção' : section.includedTagIds.some((id) => !knownTags.has(id)) ? 'Cria primeiro as etiquetas em falta' : `Adicionar tarefa a ${section.title}`} disabled={creating || choices.length === 0 || section.includedTagIds.some((id) => !knownTags.has(id))} onClick={() => addingSectionId === section.id ? setAddingSectionId(null) : openAdd(section)}><Icon name="add" /></button></span></h2>
        {missingProjects.length > 0 && <p className="saved-view-missing">Esta secção filtra projetos que já não existem.</p>}
        {addingSectionId === section.id && <form className="saved-view-add-form" onSubmit={(event) => void createTask(event, section)} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setAddingSectionId(null); setDraftTitle(''); } }}><input autoFocus aria-label={`Nova tarefa em ${section.title}`} placeholder="Nova tarefa" maxLength={500} value={draftTitle} disabled={creating} onChange={(event) => setDraftTitle(event.target.value)} />{choices.length > 1 && <select aria-label="Projeto da nova tarefa" value={draftProjectId} disabled={creating} onChange={(event) => setDraftProjectId(event.target.value)}>{choices.map((project) => <option value={project.id} key={project.id}>{project.title}</option>)}</select>}<button type="submit" disabled={creating || !draftTitle.trim() || !draftProjectId} aria-label="Guardar tarefa"><Icon name="check" /></button><button type="button" disabled={creating} aria-label="Cancelar nova tarefa" onClick={() => { setAddingSectionId(null); setDraftTitle(''); }}><Icon name="close" /></button></form>}
        {visible.length === 0 ? <p className="saved-view-empty">Sem tarefas nesta secção.</p> : <div className="saved-view-cards">{visible.map((task) => {
          const projectTitle = projectTitles.get(task.projectId) ?? 'Projeto';
          const dueLabel = cardDateLabel(task, todayDay);
          const overdue = task.dueDay !== null && task.dueDay < todayDay && !task.isDone;
          return (
            <div
              key={task.id}
              data-task-id={task.id}
              draggable
              className={`saved-view-card${task.isDone ? ' done' : ''}${dragging?.taskId === task.id ? ' dragging' : ''}${dropTarget === section.id && dropHint?.taskId === task.id ? dropHint.after ? ' drop-after' : ' drop-before' : ''}`}
              onDragStart={(event) => {
                if ((event.target as HTMLElement).closest('.saved-view-card-done')) { event.preventDefault(); return; }
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', task.id);
                setDraggedTask(event.dataTransfer, { id: task.id, title: task.title, dueWithTime: task.dueWithTime });
                setDragging({ taskId: task.id, sectionId: section.id });
                setMoveError(null);
              }}
              onDragEnd={() => { setDragging(null); setDropTarget(null); setDropHint(null); }}
            >
              <div className="saved-view-card-main">
                <button type="button" className="saved-view-card-done" disabled={updatingTaskId === task.id} aria-label={task.isDone ? `Reabrir ${task.title}` : `Concluir ${task.title}`} title={task.isDone ? 'Reabrir tarefa' : 'Concluir tarefa'} onClick={() => void toggleDone(task)}><Icon name={task.isDone ? 'check_box' : 'check_box_outline_blank'} /></button>
                <button type="button" className="saved-view-card-title" onClick={() => onOpenTask(task)}>{task.title}</button>
              </div>
              <div className="saved-view-card-meta">
                <span className="saved-view-card-project" title={projectTitle}>{projectTitle}</span>
                {dueLabel && <span className={overdue ? 'saved-view-card-date overdue' : 'saved-view-card-date'} title={task.dueDay ?? undefined}><Icon name="event" />{dueLabel}</span>}
                {task.isDone && <span className="saved-view-card-done-badge"><Icon name="check" />Concluído</span>}
                {task.tags.length > 0 && <span className="saved-view-card-tags">{task.tags.map((tag) => <span className="saved-view-card-tag" key={tag.id}>#{tag.title}</span>)}</span>}
              </div>
            </div>
          );
        })}</div>}
      </div>;
    })}</div>}
  </section>;
}
