import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesSavedViewCriteria, visibleSavedViewTasks } from '../src/features/savedViews/savedViewFilters.ts';

const section = (overrides = {}) => ({
  id: 'todo', title: 'A fazer', includedTagIds: [], excludedTagIds: [], isParentTasksOnly: false,
  assignedTaskIds: [], taskOrder: [], projectIds: [], taskDoneState: 'all',
  scheduledState: 'all', backlogState: 'all', ...overrides,
});
const task = (overrides = {}) => ({
  id: 'task', projectId: 'inbox', parentId: null, isDone: false, dueDay: null,
  dueWithTime: null, isBacklog: false, tags: [], ...overrides,
});

test('filtros de projeto, conclusão, agendamento, backlog e tarefa principal combinam por interseção', () => {
  const filters = section({ projectIds: ['work'], taskDoneState: 'open', scheduledState: 'scheduled', backlogState: 'normal', isParentTasksOnly: true });
  const matching = task({ projectId: 'work', dueWithTime: 123 });
  assert.equal(matchesSavedViewCriteria(matching, filters), true);
  for (const change of [{ projectId: 'home' }, { isDone: true }, { dueWithTime: null }, { isBacklog: true }, { parentId: 'parent' }]) {
    assert.equal(matchesSavedViewCriteria({ ...matching, ...change }, filters), false);
  }
});

test('filtros de etiquetas e estados alternativos', () => {
  const filters = section({ includedTagIds: ['a'], excludedTagIds: ['b'], taskDoneState: 'done', scheduledState: 'unscheduled', backlogState: 'backlog' });
  assert.equal(matchesSavedViewCriteria(task({ tags: [{ id: 'a' }], isDone: true, isBacklog: true }), filters), true);
  assert.equal(matchesSavedViewCriteria(task({ tags: [{ id: 'a' }, { id: 'b' }], isDone: true, isBacklog: true }), filters), false);
  assert.equal(matchesSavedViewCriteria(task({ tags: [{ id: 'a' }], isDone: true, isBacklog: true, dueDay: '2026-12-10' }), filters), false);
});

test('colocação manual vence filtros apenas na vista e a ordem guardada tem prioridade', () => {
  const board = section({ id: 'doing', projectIds: ['work'], taskOrder: ['second', 'first'] });
  const tasks = [task({ id: 'first', projectId: 'home' }), task({ id: 'second', projectId: 'work' })];
  assert.deepEqual(visibleSavedViewTasks(tasks, board, new Map([['first', 'doing']])).map((item) => item.id), ['second', 'first']);
  assert.deepEqual(visibleSavedViewTasks(tasks, board, new Map([['first', 'elsewhere']])).map((item) => item.id), ['second']);
});
