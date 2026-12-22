import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/date.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { formatClock, formatDuration, localDayBounds, logicalDayKey } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

process.env.TZ = 'Europe/Lisbon';

test('a configured start assigns early hours to the previous logical day', () => {
  assert.equal(logicalDayKey(new Date(2026, 11, 7, 3, 59), '04:00'), '2026-12-06');
  assert.equal(logicalDayKey(new Date(2026, 11, 7, 4, 0), '04:00'), '2026-12-07');
  assert.equal(logicalDayKey(new Date(2026, 11, 7, 4, 29), '04:30'), '2026-12-06');
  assert.equal(logicalDayKey(new Date(2026, 11, 7, 4, 30), '04:30'), '2026-12-07');

  const { startMs, endMs } = localDayBounds('2026-12-07', '04:00');
  assert.equal(logicalDayKey(new Date(startMs - 1), '04:00'), '2026-12-06');
  assert.equal(logicalDayKey(new Date(startMs), '04:00'), '2026-12-07');
  assert.equal(logicalDayKey(new Date(endMs - 1), '04:00'), '2026-12-07');
  assert.equal(logicalDayKey(new Date(endMs), '04:00'), '2026-12-08');
});

test('logical bounds track the source offset rule across daylight saving changes', () => {
  const spring = localDayBounds('2026-03-29', '04:00');
  const autumn = localDayBounds('2026-10-25', '04:00');
  assert.equal(spring.endMs - spring.startMs, 23 * 60 * 60 * 1000);
  assert.equal(autumn.endMs - autumn.startMs, 25 * 60 * 60 * 1000);

  for (const { startMs, endMs } of [spring, autumn]) {
    const key = logicalDayKey(new Date(startMs), '04:00');
    assert.equal(logicalDayKey(new Date(startMs - 1), '04:00') === key, false);
    assert.equal(logicalDayKey(new Date(endMs - 1), '04:00'), key);
    assert.notEqual(logicalDayKey(new Date(endMs), '04:00'), key);
  }
});

test('durations and clocks are formatted for the task rows', () => {
  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(45_000), '45s');
  assert.equal(formatDuration(90_000), '1m');
  assert.equal(formatDuration(3_600_000), '1h 00m');
  assert.equal(formatDuration(5_400_000), '1h 30m');
  assert.equal(formatClock(65_000), '01:05');
  assert.equal(formatClock(3_665_000), '1:01:05');
});
