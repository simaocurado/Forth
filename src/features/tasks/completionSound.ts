import { playChime, unlockAudio } from '../../lib/audio.ts';

const COMPLETION_NOTES = [[880, 0, 0.075], [1320, 0.055, 0.05]] as const;

export function prepareCompletionSound(): void {
  unlockAudio();
}

export function playCompletionSound(): void {
  playChime(COMPLETION_NOTES, 0.24);
}
