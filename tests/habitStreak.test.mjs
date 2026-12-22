import assert from 'node:assert/strict';
import test from 'node:test';
import { currentHabitStreak } from '../src/features/habits/habitStreak.ts';

const habit = { id: 'walk', goal: 2, weekdays: [1, 2, 3, 4, 5] };
const entry = (day, value) => ({ habitId: 'walk', day, value });

test('dia de hoje ainda por cumprir não quebra a sequência de ontem', () => {
  assert.equal(currentHabitStreak(habit, [entry('2026-12-17', 2), entry('2026-12-16', 3)], '2026-12-18'), 2);
});

test('dias não programados são ignorados e uma falha programada quebra a sequência', () => {
  const entries = [entry('2026-12-14', 2), entry('2026-12-11', 2), entry('2026-12-10', 1), entry('2026-12-09', 2)];
  assert.equal(currentHabitStreak(habit, entries, '2026-12-15'), 2);
});

test('a sequência atravessa mudança de mês sem exigir o fim de semana', () => {
  assert.equal(currentHabitStreak(habit, [entry('2026-11-02', 2), entry('2026-10-30', 2)], '2026-11-03'), 2);
});
