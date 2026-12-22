import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareCompletionSound, playCompletionSound } from '../src/features/tasks/completionSound.ts';
import { preparePomodoroSound, playPomodoroSound } from '../src/features/pomodoro/pomodoroSound.ts';

test('sons de conclusão e Pomodoro não falham quando não há AudioContext', () => {
  assert.doesNotThrow(() => {
    prepareCompletionSound();
    playCompletionSound();
    preparePomodoroSound();
    playPomodoroSound();
  });
});
