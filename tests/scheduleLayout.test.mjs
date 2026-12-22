import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutScheduleItems } from '../src/features/schedule/scheduleLayout.ts';

const item = (id, startMinute, endMinute) => ({ id, startMinute, endMinute });

test('eventos sobrepostos recebem lanes distintas e o mesmo número de colunas', () => {
  const result = layoutScheduleItems([item('a', 540, 600), item('b', 570, 630)]);
  assert.deepEqual(result.map(({ id, lane, lanes }) => [id, lane, lanes]), [['a', 0, 2], ['b', 1, 2]]);
});

test('eventos seguidos voltam a uma única coluna', () => {
  const result = layoutScheduleItems([item('a', 540, 600), item('b', 600, 660)]);
  assert.deepEqual(result.map(({ id, lane, lanes }) => [id, lane, lanes]), [['a', 0, 1], ['b', 0, 1]]);
});

test('cluster com três eventos reutiliza lanes quando uma fica livre', () => {
  const result = layoutScheduleItems([item('a', 540, 600), item('b', 570, 720), item('c', 600, 660)]);
  assert.deepEqual(result.map(({ id, lane, lanes }) => [id, lane, lanes]), [['a', 0, 2], ['b', 1, 2], ['c', 0, 2]]);
});

test('eventos em grupos diferentes não partilham lanes', () => {
  const result = layoutScheduleItems([item('a', 540, 600), item('b', 570, 630), item('c', 720, 780)]);
  assert.deepEqual(result.map(({ id, lane, lanes }) => [id, lane, lanes]), [['a', 0, 2], ['b', 1, 2], ['c', 0, 1]]);
});
