export function localDayKey(date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function dayStartOffsetMs(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return ((hours * 60) + minutes) * 60_000;
}

export function logicalDayKey(date: Date, dayStart: string): string {
  return localDayKey(new Date(date.getTime() - dayStartOffsetMs(dayStart)));
}

export function localDayBounds(dayKey: string, dayStart = '00:00'): { startMs: number; endMs: number } {
  const [year, month, day] = dayKey.split('-').map(Number);
  const offsetMs = dayStartOffsetMs(dayStart);
  return {
    startMs: new Date(year, month - 1, day).getTime() + offsetMs,
    endMs: new Date(year, month - 1, day + 1).getTime() + offsetMs,
  };
}

export function localDateTimeInput(timestamp: number): string {
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${localDayKey(date)}T${hours}:${minutes}`;
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${seconds}s`;
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`;
}
