import { playChime, unlockAudio } from '../../lib/audio.ts';

const POMODORO_NOTES = [[659.25, 0, 0.065], [880, 0.16, 0.06], [1108.73, 0.32, 0.055]] as const;

export function preparePomodoroSound(): void {
  unlockAudio();
}

export function playPomodoroSound(): void {
  playChime(POMODORO_NOTES, 0.5);
}
