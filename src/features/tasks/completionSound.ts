let audioContext: AudioContext | null = null;

export function prepareCompletionSound(): void {
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state === 'suspended') void audioContext.resume();
  } catch { /* Audio is optional when the WebView has no output device. */ }
}

export function playCompletionSound(): void {
  const context = audioContext;
  if (!context || context.state !== 'running') return;
  const now = context.currentTime;
  for (const [frequency, delay, volume] of [[880, 0, 0.065], [1320, 0.055, 0.042]]) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, now + delay);
    gain.gain.exponentialRampToValueAtTime(volume, now + delay + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.24);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now + delay);
    oscillator.stop(now + delay + 0.25);
  }
}
