import { useRef, type ReactNode } from 'react';
import type { TaskSearchResponse, TaskSearchResult } from '../../types/search';
import { INBOX_PROJECT_ID, type Project } from '../../types/project';
import Icon from '../../components/Icon';

type Props = {
  query: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
  includeCompleted: boolean;
  onIncludeCompletedChange: (include: boolean) => void;
  response: TaskSearchResponse | null;
  loading: boolean;
  onOpenResult: (result: TaskSearchResult) => void;
  onOpenProject: (project: Project) => void;
  onRestoreResult: (result: TaskSearchResult) => void;
};

function highlight(text: string, query: string): ReactNode {
  const needle = query.trim();
  if (!needle) return text;
  const lowerText = text.toLocaleLowerCase('pt-PT');
  const lowerNeedle = needle.toLocaleLowerCase('pt-PT');
  const parts: ReactNode[] = [];
  let cursor = 0;
  let index = lowerText.indexOf(lowerNeedle);
  while (index !== -1) {
    if (index > cursor) parts.push(text.slice(cursor, index));
    parts.push(<mark key={index}>{text.slice(index, index + needle.length)}</mark>);
    cursor = index + needle.length;
    index = lowerText.indexOf(lowerNeedle, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export default function SearchView({
  query,
  onQueryChange,
  onClose,
  includeCompleted,
  onIncludeCompletedChange,
  response,
  loading,
  onOpenResult,
  onOpenProject,
  onRestoreResult,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const trimmedQuery = query.trim();
  const hasResults = Boolean(response && (response.projects.length > 0 || response.results.length > 0 || response.deletedResults.length > 0));
  const totalResults = response ? response.projects.length + response.results.length + response.deletedResults.length : 0;
  const clearQuery = () => {
    onQueryChange('');
    inputRef.current?.focus();
  };

  return (
    <section className="search-view" aria-label="Pesquisa global">
      <p className="search-intro">Pesquisa por título, subtarefas, notas, etiquetas ou nome do projeto.</p>
      <div className="search-panel">
        <div className="search-input-wrap">
          <Icon name="search" />
          <label className="visually-hidden" htmlFor="global-search">Pesquisar projetos e tarefas</label>
          <input
            ref={inputRef}
            id="global-search"
            type="search"
            maxLength={200}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }}
            placeholder="Pesquisar tarefas e projetos"
            aria-controls="search-results-region"
            autoComplete="off"
          />
          {query && <button type="button" className="search-clear-button" onClick={clearQuery} aria-label="Limpar pesquisa" title="Limpar pesquisa"><Icon name="close" /></button>}
        </div>
        <div className="search-controls-row">
          <label className="search-completed-toggle">
            <input type="checkbox" checked={includeCompleted} onChange={(event) => onIncludeCompletedChange(event.target.checked)} />
            <span>Incluir concluídas</span>
          </label>
          {trimmedQuery && !loading && response && hasResults && (
            <span className="search-summary-count" role="status">{totalResults} {totalResults === 1 ? 'resultado' : 'resultados'}</span>
          )}
        </div>
      </div>

      <div id="search-results-region">
        {!trimmedQuery ? (
          <div className="search-state">
            <span className="search-state-icon"><Icon name="search" /></span>
            <h3>Pesquisa em todas as tarefas</h3>
            <p>Procura por título, subtarefas, notas, etiquetas ou nome do projeto. Os resultados incluem projetos e tarefas eliminadas que podes restaurar.</p>
            <div className="search-tips">
              <span className="search-tip"><kbd>Shift</kbd><span>+</span><kbd>F</kbd> abrir pesquisa</span>
              <span className="search-tip"><kbd>Esc</kbd> fechar</span>
            </div>
          </div>
        ) : loading ? (
          <div className="search-state search-state-loading" role="status">
            <span className="search-spinner" aria-hidden="true" />
            <p>A pesquisar…</p>
          </div>
        ) : hasResults && response ? (
          <div className="search-results">
            {response.projects.length > 0 && (
              <section className="search-group" aria-labelledby="search-projects-heading">
                <h3 className="search-group-heading" id="search-projects-heading"><Icon name="folder" /><span>Projetos</span><span className="search-group-count">{response.projects.length}</span></h3>
                <ul className="search-result-list">
                  {response.projects.map((project) => (
                    <li key={`project-${project.id}`}>
                      <button type="button" className="search-result-button" onClick={() => onOpenProject(project)} aria-label={`Abrir projeto ${project.title}`}>
                        <span className="search-result-icon"><Icon name={project.id === INBOX_PROJECT_ID ? 'inbox' : 'folder'} /></span>
                        <span className="search-result-body">
                          <strong className="search-result-title">{highlight(project.title, query)}</strong>
                          <span className="search-result-meta">Projeto</span>
                        </span>
                        <Icon name="chevron_right" className="search-result-arrow" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {response.results.length > 0 && (
              <section className="search-group" aria-labelledby="search-tasks-heading">
                <h3 className="search-group-heading" id="search-tasks-heading"><Icon name="task_alt" /><span>Tarefas</span><span className="search-group-count">{response.results.length}</span></h3>
                <ul className="search-result-list">
                  {response.results.map((result) => (
                    <li key={result.id}>
                      <button type="button" className="search-result-button" onClick={() => onOpenResult(result)} aria-label={`Abrir ${result.title} em ${result.projectTitle}`}>
                        <span className={result.isDone ? 'search-result-icon is-done' : 'search-result-icon'}><Icon name={result.isDone ? 'check_box' : 'check_box_outline_blank'} /></span>
                        <span className="search-result-body">
                          <strong className={result.isDone ? 'search-result-title is-done' : 'search-result-title'}>{highlight(result.title, query)}</strong>
                          <span className="search-result-meta">
                            {result.parentTitle && <span className="search-result-parent">{highlight(result.parentTitle, query)} <span aria-hidden="true">›</span></span>}
                            <span className="search-result-project"><Icon name="folder" />{highlight(result.projectTitle, query)}</span>
                            {result.isBacklog && <span className="search-badge">Backlog</span>}
                            {result.matchedInTag && <span className="search-badge"><Icon name="label" />Etiqueta</span>}
                            {result.matchedInNotes && <span className="search-badge"><Icon name="notes" />Notas</span>}
                          </span>
                        </span>
                        <Icon name="chevron_right" className="search-result-arrow" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {response.deletedResults.length > 0 && (
              <section className="search-group" aria-labelledby="search-deleted-heading">
                <h3 className="search-group-heading" id="search-deleted-heading"><Icon name="delete" /><span>Eliminadas</span><span className="search-group-count">{response.deletedResults.length}</span></h3>
                <ul className="search-result-list">
                  {response.deletedResults.map((result) => (
                    <li key={`deleted-${result.id}`}>
                      <button type="button" className="search-result-button" onClick={() => onRestoreResult(result)} aria-label={`Restaurar ${result.title} em ${result.projectTitle}`}>
                        <span className="search-result-icon is-deleted"><Icon name="delete" /></span>
                        <span className="search-result-body">
                          <strong className="search-result-title">{highlight(result.title, query)}</strong>
                          <span className="search-result-meta">
                            {result.parentTitle && <span className="search-result-parent">{highlight(result.parentTitle, query)} <span aria-hidden="true">›</span></span>}
                            <span className="search-result-project"><Icon name="folder" />{highlight(result.projectTitle, query)}</span>
                          </span>
                        </span>
                        <span className="search-result-restore"><Icon name="restart_alt" />Restaurar</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        ) : (
          <div className="search-state">
            <span className="search-state-icon"><Icon name="search" /></span>
            <h3>Sem resultados para «{trimmedQuery}»</h3>
            {response?.hasHiddenCompleted ? (
              <>
                <p>Só há tarefas concluídas com este título. Ativa “Incluir concluídas” para as ver.</p>
                <button type="button" className="search-inline-action" onClick={() => onIncludeCompletedChange(true)}>Incluir concluídas</button>
              </>
            ) : (
              <p>Tenta outra palavra ou verifica a ortografia.</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
