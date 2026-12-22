import Icon from '../../components/Icon';
import { TASK_SORT_FIELDS, defaultTaskSortDirection, type TaskSort, type TaskSortField } from './taskSort';

type Props = {
  id: string;
  sort: TaskSort;
  onChange: (sort: TaskSort) => void;
};

export default function TaskSortControl({ id, sort, onChange }: Props) {
  return (
    <div className="task-sort-control" role="group" aria-label="Ordenar tarefas">
      <span className="task-sort-icon"><Icon name="sort" /></span>
      <label className="task-sort-label" htmlFor={id}>Ordenar por</label>
      <span className="task-sort-select-wrap">
        <select
          id={id}
          value={sort.field}
          onChange={(event) => {
            const field = event.target.value as TaskSortField;
            onChange({ field, direction: field === 'manual' ? 'asc' : defaultTaskSortDirection(field) });
          }}
        >
          {TASK_SORT_FIELDS.map((field) => <option key={field.id} value={field.id}>{field.label}</option>)}
        </select>
        <Icon name="expand_more" />
      </span>
      <button
        type="button"
        className="task-sort-direction"
        disabled={sort.field === 'manual'}
        onClick={() => onChange({ ...sort, direction: sort.direction === 'asc' ? 'desc' : 'asc' })}
        aria-label={sort.direction === 'asc' ? 'Ordenar de forma decrescente' : 'Ordenar de forma crescente'}
        title={sort.direction === 'asc' ? 'Ordem crescente' : 'Ordem decrescente'}
      >
        <Icon name={sort.direction === 'asc' ? 'arrow_upward' : 'arrow_downward'} />
      </button>
    </div>
  );
}
