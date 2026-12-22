import type { TaskSearchResponse, TaskSearchResult } from '../../types/search';
import type { Project } from '../../types/project';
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
  return (
    <section className="search-view" aria-label="Pesquisa global">
      <div className="search-controls">
        <label className="search-input-wrap" htmlFor="global-search">
          <Icon name="search" />
          <input id="global-search" type="search" maxLength={200} value={query} onChange={(event) => onQueryChange(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }} placeholder="Pesquisar tarefas e projetos" aria-label="Pesquisar projetos e tarefas" autoComplete="off" />
        </label>
        <label className="search-completed-toggle">
          <input type="checkbox" checked={includeCompleted} onChange={(event) => onIncludeCompletedChange(event.target.checked)} />
          Incluir concluídas
        </label>
      </div>
      {!query.trim() ? (
        <p className="search-message">Pesquisa projetos, tarefas, subtarefas, notas e etiquetas.</p>
      ) : loading ? (
        <p className="search-message" role="status">A pesquisar…</p>
      ) : response && (response.projects.length > 0 || response.results.length > 0 || response.deletedResults.length > 0) ? (
        <ul className="search-results">
          {response.projects.map((project) => (
            <li key={`project-${project.id}`}>
              <button type="button" onClick={() => onOpenProject(project)} aria-label={`Abrir projeto ${project.title}`}>
                <span className="search-result-title">{project.title}</span>
                <span className="search-result-meta">Projeto</span>
              </button>
            </li>
          ))}
          {response.results.map((result) => (
            <li key={result.id}>
              <button type="button" onClick={() => onOpenResult(result)} aria-label={`Abrir ${result.title} em ${result.projectTitle}`}>
                <span className={result.isDone ? 'search-result-title is-done' : 'search-result-title'}>{result.title}</span>
                <span className="search-result-meta">
                  {result.parentTitle && `${result.parentTitle} › `}{result.projectTitle}{result.isBacklog && ' · Backlog'}{result.matchedInTag && ' · Na etiqueta'}{result.matchedInNotes && ' · Nas notas'}
                </span>
              </button>
            </li>
          ))}
          {response.deletedResults.map((result) => (
            <li key={`deleted-${result.id}`}>
              <button type="button" onClick={() => onRestoreResult(result)} aria-label={`Restaurar ${result.title} em ${result.projectTitle}`}>
                <span className="search-result-title">{result.title}</span>
                <span className="search-result-meta">{result.projectTitle} · Eliminada · Restaurar{result.parentTitle && ` · ${result.parentTitle}`}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="search-message">
          {response?.hasHiddenCompleted ? 'Só há tarefas concluídas com este título. Ativa “Incluir concluídas”.' : 'Nenhuma tarefa encontrada.'}
        </p>
      )}
    </section>
  );
}
