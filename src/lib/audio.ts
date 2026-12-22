let audioContext: AudioContext | null = null;

export type ChimeNote = readonly [frequency: number, delay: number, volume: number];

function getAudioContext(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  try {
    audioContext ??= new AudioContext();
    return audioContext;
  } catch {
    return null;
  }
}

export function unlockAudio(): void {
  const context = getAudioContext();
  if (!context) return;
  const state = context.state as string;
  if (state === 'suspended' || state === 'interrupted') {
    void context.resume().catch(() => { /* Audio is optional when the WebView has no output device. */ });
  }
}

export function playChime(notes: readonly ChimeNote[], ringSeconds: number): void {
  const context = getAudioContext();
  if (!context) return;
  const state = context.state as string;
  if (state === 'closed') return;
  if (state !== 'running') {
    void context.resume().catch(() => { /* Scheduling still succeeds when resume is available later. */ });
  }
  const now = context.currentTime;
  for (const [frequency, delay, volume] of notes) {
    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(volume, now + delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + ringSeconds);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now + delay);
      oscillator.stop(now + delay + ringSeconds + 0.02);
    } catch { /* Ignore a failed note so the remaining notes can still play. */ }
  }
}
