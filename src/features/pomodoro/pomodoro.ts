export type PomodoroMode = 'focus' | 'shortBreak' | 'longBreak';

export type PomodoroState = {
  mode: PomodoroMode;
  durationMs: number;
  remainingMs: number;
  endsAt: number | null;
  completedFocus: number;
};

export type PomodoroIntervals = Record<PomodoroMode, number>;

export const DEFAULT_POMODORO_INTERVALS: PomodoroIntervals = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
};

export const POMODORO_LIMITS: Record<PomodoroMode, { min: number; max: number }> = {
  focus: { min: 1, max: 180 },
  shortBreak: { min: 1, max: 60 },
  longBreak: { min: 1, max: 90 },
};

export const POMODORO_DURATION: Record<PomodoroMode, number> = {
  focus: 25 * 60_000,
  shortBreak: 5 * 60_000,
  longBreak: 15 * 60_000,
};

export function pomodoroDuration(mode: PomodoroMode, intervals: PomodoroIntervals): number {
  return intervals[mode] * 60_000;
}

export function validPomodoroIntervals(value: unknown): value is PomodoroIntervals {
  if (!value || typeof value !== 'object') return false;
  return (Object.keys(POMODORO_LIMITS) as PomodoroMode[]).every((mode) => {
    const minutes = (value as Record<string, unknown>)[mode];
    return typeof minutes === 'number' && Number.isInteger(minutes)
      && minutes >= POMODORO_LIMITS[mode].min && minutes <= POMODORO_LIMITS[mode].max;
  });
}

export function readPomodoroIntervals(raw: string | null): PomodoroIntervals {
  if (!raw) return DEFAULT_POMODORO_INTERVALS;
  try {
    const value: unknown = JSON.parse(raw);
    return validPomodoroIntervals(value) ? value : DEFAULT_POMODORO_INTERVALS;
  } catch {
    return DEFAULT_POMODORO_INTERVALS;
  }
}

export function newPomodoroState(intervals: PomodoroIntervals = DEFAULT_POMODORO_INTERVALS): PomodoroState {
  const durationMs = pomodoroDuration('focus', intervals);
  return { mode: 'focus', durationMs, remainingMs: durationMs, endsAt: null, completedFocus: 0 };
}

export function pomodoroRemaining(state: PomodoroState, now: number): number {
  return state.endsAt === null ? state.remainingMs : Math.max(0, state.endsAt - now);
}

export function applyPomodoroIntervals(state: PomodoroState, intervals: PomodoroIntervals): PomodoroState {
  if (state.endsAt !== null || state.remainingMs !== state.durationMs) return state;
  const durationMs = pomodoroDuration(state.mode, intervals);
  return { ...state, durationMs, remainingMs: durationMs };
}

export function completePomodoroPhase(state: PomodoroState, now: number, intervals: PomodoroIntervals = DEFAULT_POMODORO_INTERVALS): PomodoroState {
  if (state.endsAt === null || state.endsAt > now) return state;
  const completedFocus = state.completedFocus + (state.mode === 'focus' ? 1 : 0);
  const mode: PomodoroMode = state.mode === 'focus'
    ? completedFocus % 4 === 0 ? 'longBreak' : 'shortBreak'
    : 'focus';
  const durationMs = pomodoroDuration(mode, intervals);
  return { mode, durationMs, remainingMs: durationMs, endsAt: null, completedFocus };
}

export function readPomodoroState(raw: string | null, now: number, intervals: PomodoroIntervals = DEFAULT_POMODORO_INTERVALS): PomodoroState {
  if (!raw) return newPomodoroState(intervals);
  try {
    const saved: PomodoroState = JSON.parse(raw);
    if (!saved || !Object.hasOwn(POMODORO_DURATION, saved.mode)) return newPomodoroState(intervals);
    const durationMs = saved.durationMs ?? POMODORO_DURATION[saved.mode];
    if (!Number.isFinite(durationMs) || durationMs < 60_000 || durationMs > 180 * 60_000
      || !Number.isFinite(saved.remainingMs) || saved.remainingMs < 0 || saved.remainingMs > durationMs
      || (saved.endsAt !== null && (!Number.isFinite(saved.endsAt) || saved.endsAt < 0))
      || !Number.isSafeInteger(saved.completedFocus) || saved.completedFocus < 0) return newPomodoroState(intervals);
    return completePomodoroPhase({ ...saved, durationMs }, now, intervals);
  } catch {
    return newPomodoroState(intervals);
  }
}
