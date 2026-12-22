import assert from 'node:assert/strict';
import test from 'node:test';
import { TASK_DRAG_TYPE, isTaskDrag, readDraggedTask, setDraggedTask } from '../src/features/schedule/taskDrag.ts';

function mockDataTransfer() {
  return {
    store: {},
    types: [],
    setData(type, value) { this.store[type] = value; if (!this.types.includes(type)) this.types.push(type); },
    getData(type) { return this.store[type] ?? ''; },
  };
}

test('arrastar tarefa guarda e recupera id e título no tipo próprio', () => {
  const transfer = mockDataTransfer();
  setDraggedTask(transfer, { id: 'task-1', title: 'Preparar apresentação' });
  assert.equal(isTaskDrag(transfer), true);
  assert.ok(transfer.types.includes(TASK_DRAG_TYPE));
  assert.deepEqual(readDraggedTask(transfer), { id: 'task-1', title: 'Preparar apresentação' });
});

test('arrastar tarefa agendada preserva dueWithTime', () => {
  const transfer = mockDataTransfer();
  setDraggedTask(transfer, { id: 'task-2', title: 'Reunião', dueWithTime: 123456 });
  assert.deepEqual(readDraggedTask(transfer), { id: 'task-2', title: 'Reunião', dueWithTime: 123456 });
});

test('dados de arrasto inválidos são ignorados', () => {
  const transfer = mockDataTransfer();
  transfer.setData(TASK_DRAG_TYPE, '{"id":42}');
  assert.equal(isTaskDrag(transfer), true);
  assert.equal(readDraggedTask(transfer), null);
  assert.equal(readDraggedTask(mockDataTransfer()), null);
});
