import type { Task } from '../../types/task';

export type TaskSortField = 'manual' | 'title' | 'due' | 'created' | 'estimate';
export type SortDirection = 'asc' | 'desc';
export type TaskSort = { field: TaskSortField; direction: SortDirection };

export const TASK_SORT_FIELDS: { id: TaskSortField; label: string }[] = [
  { id: 'manual', label: 'Ordem manual' },
  { id: 'title', label: 'Nome' },
  { id: 'due', label: 'Data' },
  { id: 'created', label: 'Criação' },
  { id: 'estimate', label: 'Estimativa' },
];

export const DEFAULT_TASK_SORT: TaskSort = { field: 'manual', direction: 'asc' };
const SORT_FIELDS = new Set<TaskSortField>(TASK_SORT_FIELDS.map((item) => item.id));

export function defaultTaskSortDirection(field: TaskSortField): SortDirection {
  return field === 'created' ? 'desc' : 'asc';
}

export function readTaskSort(raw: string | null): TaskSort {
  if (!raw) return DEFAULT_TASK_SORT;
  try {
    const parsed = JSON.parse(raw) as Partial<TaskSort> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_TASK_SORT;
    const field = typeof parsed.field === 'string' && SORT_FIELDS.has(parsed.field as TaskSortField)
      ? parsed.field as TaskSortField
      : 'manual';
    if (field === 'manual') return { field: 'manual', direction: 'asc' };
    const direction = parsed.direction === 'asc' || parsed.direction === 'desc'
      ? parsed.direction
      : defaultTaskSortDirection(field);
    return { field, direction };
  } catch {
    return DEFAULT_TASK_SORT;
  }
}

function dueValue(task: Task): number | null {
  if (task.dueWithTime !== null) return task.dueWithTime;
  if (!task.dueDay) return null;
  const timestamp = new Date(`${task.dueDay}T12:00:00`).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function titleCompare(left: Task, right: Task): number {
  return left.title.localeCompare(right.title, 'pt', { sensitivity: 'base', numeric: true });
}

export function compareTasks(left: Task, right: Task, sort: TaskSort): number {
  if (sort.field === 'manual') return 0;
  const factor = sort.direction === 'asc' ? 1 : -1;
  if (sort.field === 'title') return factor * titleCompare(left, right);
  if (sort.field === 'created') return factor * (left.created - right.created) || titleCompare(left, right);
  if (sort.field === 'due') {
    const leftDue = dueValue(left);
    const rightDue = dueValue(right);
    if (leftDue === null && rightDue === null) return titleCompare(left, right);
    if (leftDue === null) return 1;
    if (rightDue === null) return -1;
    return factor * (leftDue - rightDue) || titleCompare(left, right);
  }
  if (sort.field === 'estimate') {
    const leftEstimate = left.timeEstimate;
    const rightEstimate = right.timeEstimate;
    if (leftEstimate === null && rightEstimate === null) return titleCompare(left, right);
    if (leftEstimate === null) return 1;
    if (rightEstimate === null) return -1;
    return factor * (leftEstimate - rightEstimate) || titleCompare(left, right);
  }
  return 0;
}

export function sortTasks<T extends Task>(tasks: T[], sort: TaskSort): T[] {
  if (sort.field === 'manual') return tasks;
  return [...tasks].sort((left, right) => compareTasks(left, right, sort));
}
