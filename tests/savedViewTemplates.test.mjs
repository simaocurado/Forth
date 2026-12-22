import assert from 'node:assert/strict';
import test from 'node:test';
import { kanbanTemplate, matrixTemplate, templateTagName } from '../src/features/savedViews/savedViewTemplates.ts';

const tag = (id, title) => ({ id, title, created: 0 });

test('Kanban reutiliza a etiqueta de progresso e deixa concluídas com ela visíveis', () => {
  const board = kanbanTemplate([tag('progress', 'Em Progresso')]);
  assert.equal(board.cols, 3);
  assert.deepEqual(board.sections.map((section) => section.title), ['A Fazer', 'Em progresso', 'Concluído']);
  assert.deepEqual(board.sections.map((section) => section.taskDoneState), ['open', 'open', 'done']);
  assert.deepEqual(board.sections.map((section) => section.backlogState), ['normal', 'normal', 'normal']);
  assert.deepEqual(board.sections[0].excludedTagIds, ['progress']);
  assert.deepEqual(board.sections[1].includedTagIds, ['progress']);
  assert.deepEqual(board.sections[2].excludedTagIds, []);
  assert.equal(new Set(board.sections.map((section) => section.id)).size, 3);
});

test('Matriz 2×2 usa os quatro quadrantes e conserva tarefas concluídas', () => {
  const board = matrixTemplate([tag('important', 'Important'), tag('urgent', 'Urgente')]);
  assert.equal(board.cols, 2);
  assert.deepEqual(board.sections.map((section) => section.includedTagIds), [['urgent', 'important'], ['important'], ['urgent'], []]);
  assert.deepEqual(board.sections.map((section) => section.excludedTagIds), [[], ['urgent'], ['important'], ['urgent', 'important']]);
  assert.ok(board.sections.every((section) => section.isParentTasksOnly && section.taskDoneState === 'all'));
});

test('etiquetas ausentes têm nomes estáveis para as criar depois', () => {
  const kanban = kanbanTemplate([]);
  const matrix = matrixTemplate([]);
  assert.equal(templateTagName(kanban.sections[1].includedTagIds[0]), 'Em progresso');
  assert.equal(templateTagName(matrix.sections[0].includedTagIds[0]), 'Urgente');
  assert.equal(templateTagName(matrix.sections[0].includedTagIds[1]), 'Importante');
  assert.equal(templateTagName('removed-tag'), null);
});
