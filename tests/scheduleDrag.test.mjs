import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/features/schedule/scheduleDrag.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { rangeForScheduleDrag } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);

test('dragging from eight to noon fills the exact interval', () => {
  assert.deepEqual(rangeForScheduleDrag(8 * 60, 12 * 60), { startMinute: 480, endMinute: 720 });
  assert.deepEqual(rangeForScheduleDrag(12 * 60, 8 * 60), { startMinute: 480, endMinute: 720 });
});

test('selection snaps to half hours and stays within the day', () => {
  assert.deepEqual(rangeForScheduleDrag(8 * 60, 9 * 60 + 1), { startMinute: 480, endMinute: 570 });
  assert.deepEqual(rangeForScheduleDrag(23 * 60 + 30, 25 * 60), { startMinute: 1410, endMinute: 1439 });
});
