import assert from 'node:assert/strict';
import test from 'node:test';
import { projectYearHeatmap, projectYearSummary } from '../src/features/projects/projectHistory.ts';

test('resume dias de trabalho por mês e por semana sem misturar anos', () => {
  const entries = [
    { day: '2025-12-31', ms: 10, taskCount: 1 },
    { day: '2026-01-01', ms: 60_000, taskCount: 1 },
    { day: '2026-01-02', ms: 120_000, taskCount: 2 },
    { day: '2026-02-02', ms: 180_000, taskCount: 1 },
  ];
  const result = projectYearSummary(entries, 2026);
  assert.equal(result.days, 3);
  assert.equal(result.ms, 360_000);
  assert.deepEqual(result.months.slice(0, 2).map(({ days, ms }) => [days, ms]), [[2, 180_000], [1, 180_000]]);
  assert.deepEqual(result.weeks.map(({ start, days }) => [start, days]), [['2026-02-02', 1], ['2025-12-29', 2]]);
});

test('mapa inclui o dia bissexto e células de alinhamento fora do ano', () => {
  const cells = projectYearHeatmap([{ day: '2024-02-29', ms: 42, taskCount: 1 }], 2024);
  assert.equal(cells.filter(({ inYear }) => inYear).length, 366);
  assert.equal(cells.find(({ day }) => day === '2024-02-29')?.ms, 42);
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].day, '2024-01-01');
});
