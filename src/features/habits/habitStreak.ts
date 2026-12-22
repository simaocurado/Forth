import { localDayKey } from '../../lib/date.ts';

export type StreakHabit = { id: string; goal: number; weekdays: number[] };
export type StreakEntry = { habitId: string; day: string; value: number };

export function currentHabitStreak(habit: StreakHabit, entries: StreakEntry[], todayDay: string): number {
  const [year, month, day] = todayDay.split('-').map(Number);
  const cursor = new Date(year, month - 1, day, 12);
  const values = new Map(entries.filter((entry) => entry.habitId === habit.id).map((entry) => [entry.day, entry.value]));
  let streak = 0;
  for (let offset = 0; offset < 366; offset++) {
    if (habit.weekdays.includes(cursor.getDay())) {
      const value = values.get(localDayKey(cursor)) ?? 0;
      if (value >= habit.goal) streak++;
      else if (offset > 0) break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
