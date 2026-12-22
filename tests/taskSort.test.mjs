import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_TASK_SORT, readTaskSort, sortTasks } from '../src/features/tasks/taskSort.ts';

function task(id, title, overrides = {}) {
  return {
    id, title, created: 0, isDone: false, doneOn: null, projectId: 'INBOX_PROJECT', parentId: null,
    isBacklog: false, dueDay: null, dueWithTime: null, notes: '', timeSpent: 0, timeEstimate: null, tags: [],
    ...overrides,
  };
}

test('preferência de ordenação inválida volta à ordem manual', () => {
  assert.deepEqual(readTaskSort(null), DEFAULT_TASK_SORT);
  assert.deepEqual(readTaskSort('não é json'), DEFAULT_TASK_SORT);
  assert.deepEqual(readTaskSort('{"field":"desconhecido"}'), DEFAULT_TASK_SORT);
  assert.deepEqual(readTaskSort('{"field":"title","direction":"desc"}'), { field: 'title', direction: 'desc' });
  assert.deepEqual(readTaskSort('{"field":"created"}'), { field: 'created', direction: 'desc' });
});

test('ordena por nome, data, criação e estimativa', () => {
  const tasks = [
    task('a', 'Bravo', { dueDay: '2026-12-22', created: 2, timeEstimate: 120_000 }),
    task('b', 'alfa', { dueDay: '2026-12-20', created: 3, timeEstimate: 60_000 }),
    task('c', 'Charlie', { created: 1 }),
  ];
  assert.deepEqual(sortTasks(tasks, { field: 'title', direction: 'asc' }).map((item) => item.id), ['b', 'a', 'c']);
  assert.deepEqual(sortTasks(tasks, { field: 'title', direction: 'desc' }).map((item) => item.id), ['c', 'a', 'b']);
  assert.deepEqual(sortTasks(tasks, { field: 'due', direction: 'asc' }).map((item) => item.id), ['b', 'a', 'c']);
  assert.deepEqual(sortTasks(tasks, { field: 'created', direction: 'desc' }).map((item) => item.id), ['b', 'a', 'c']);
  assert.deepEqual(sortTasks(tasks, { field: 'estimate', direction: 'asc' }).map((item) => item.id), ['b', 'a', 'c']);
  assert.equal(sortTasks(tasks, { field: 'manual', direction: 'asc' }), tasks);
});
