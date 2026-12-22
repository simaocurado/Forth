import { localDayKey } from '../../lib/date.ts';

export type ProjectHistoryDay = { day: string; ms: number; taskCount: number };

export function projectYearSummary(entries: ProjectHistoryDay[], year: number) {
  const days = entries.filter((entry) => entry.day.startsWith(`${year}-`) && entry.ms > 0);
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = String(index + 1).padStart(2, '0');
    const inMonth = days.filter((entry) => entry.day.slice(5, 7) === month);
    return { month: index + 1, days: inMonth.length, ms: inMonth.reduce((sum, entry) => sum + entry.ms, 0) };
  });
  const weeks = new Map<string, { start: string; days: number; ms: number; taskCount: number }>();
  for (const entry of days) {
    const [y, m, d] = entry.day.split('-').map(Number);
    const date = new Date(y, m - 1, d, 12);
    date.setDate(date.getDate() - (date.getDay() + 6) % 7);
    const start = localDayKey(date);
    const current = weeks.get(start) ?? { start, days: 0, ms: 0, taskCount: 0 };
    current.days++;
    current.ms += entry.ms;
    current.taskCount += entry.taskCount;
    weeks.set(start, current);
  }
  return {
    days: days.length,
    ms: days.reduce((sum, entry) => sum + entry.ms, 0),
    months,
    weeks: [...weeks.values()].sort((a, b) => b.start.localeCompare(a.start)),
  };
}

export function projectYearHeatmap(entries: ProjectHistoryDay[], year: number) {
  const byDay = new Map(entries.map((entry) => [entry.day, entry.ms]));
  const cursor = new Date(year, 0, 1, 12);
  cursor.setDate(cursor.getDate() - (cursor.getDay() + 6) % 7);
  const end = new Date(year, 11, 31, 12);
  end.setDate(end.getDate() + (7 - end.getDay()) % 7);
  const cells: { day: string; ms: number; inYear: boolean }[] = [];
  while (cursor <= end) {
    const day = localDayKey(cursor);
    cells.push({ day, ms: byDay.get(day) ?? 0, inYear: cursor.getFullYear() === year });
    cursor.setDate(cursor.getDate() + 1);
  }
  return cells;
}
