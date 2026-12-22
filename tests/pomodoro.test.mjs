import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/features/pomodoro/pomodoro.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { applyPomodoroIntervals, completePomodoroPhase, DEFAULT_POMODORO_INTERVALS, newPomodoroState, pomodoroRemaining, POMODORO_DURATION, readPomodoroIntervals, readPomodoroState } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);

test('focus finishes into a paused short break and every fourth focus into a long break', () => {
  const first = completePomodoroPhase({ ...newPomodoroState(), endsAt: 100 }, 100);
  assert.deepEqual(first, { mode: 'shortBreak', durationMs: POMODORO_DURATION.shortBreak, remainingMs: POMODORO_DURATION.shortBreak, endsAt: null, completedFocus: 1 });
  const fourth = completePomodoroPhase({ ...newPomodoroState(), endsAt: 100, completedFocus: 3 }, 100);
  assert.equal(fourth.mode, 'longBreak');
  assert.equal(fourth.completedFocus, 4);
  assert.equal(completePomodoroPhase({ ...newPomodoroState(), endsAt: 101 }, 100).mode, 'focus');
});

test('custom intervals persist, apply to the next phase and keep an active countdown', () => {
  const custom = { focus: 45, shortBreak: 10, longBreak: 20 };
  assert.deepEqual(readPomodoroIntervals(JSON.stringify(custom)), custom);
  assert.deepEqual(readPomodoroIntervals('{bad'), DEFAULT_POMODORO_INTERVALS);
  assert.deepEqual(readPomodoroIntervals(JSON.stringify({ focus: 0, shortBreak: 5, longBreak: 15 })), DEFAULT_POMODORO_INTERVALS);
  const ready = applyPomodoroIntervals(newPomodoroState(), custom);
  assert.equal(ready.durationMs, 45 * 60_000);
  assert.equal(ready.remainingMs, 45 * 60_000);
  const running = { ...newPomodoroState(), endsAt: 50_000 };
  assert.equal(applyPomodoroIntervals(running, custom), running);
  assert.equal(completePomodoroPhase({ ...running, endsAt: 100 }, 100, custom).durationMs, 10 * 60_000);
});

test('saved running session uses its deadline after reopening and invalid data resets safely', () => {
  const saved = { ...newPomodoroState(), remainingMs: 2000, endsAt: 5000 };
  assert.equal(pomodoroRemaining(readPomodoroState(JSON.stringify(saved), 4000), 4000), 1000);
  assert.equal(readPomodoroState(JSON.stringify(saved), 6000).mode, 'shortBreak');
  const legacy = { mode: 'focus', remainingMs: 2000, endsAt: 5000, completedFocus: 2 };
  assert.equal(readPomodoroState(JSON.stringify(legacy), 4000).durationMs, POMODORO_DURATION.focus);
  assert.deepEqual(readPomodoroState('{bad', 6000), newPomodoroState());
});
