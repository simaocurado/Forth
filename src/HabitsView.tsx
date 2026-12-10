import { useMemo, useState } from 'react';
import { localDayKey } from './date';

type Props = { todayDay: string };

const weekdayNames = ['DOM.', 'SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.'];

export default function HabitsView({ todayDay }: Props) {
  const [weekOffset, setWeekOffset] = useState(0);
  const days = useMemo(() => {
    const [year, month, day] = todayDay.split('-').map(Number);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(year, month - 1, day - 6 + weekOffset * 7 + index);
      return { key: localDayKey(date), weekday: weekdayNames[date.getDay()], date: String(date.getDate()).padStart(2, '0') };
    });
  }, [todayDay, weekOffset]);

  return (
    <section className="habits-view" aria-label="Hábitos">
      <div className="habits-navigation">
        <button type="button" onClick={() => setWeekOffset((value) => value - 1)} aria-label="Semana anterior">‹</button>
        <span>{days[0].date}/{days[0].key.slice(5, 7)} - {days[6].date}/{days[6].key.slice(5, 7)}</span>
        <button type="button" onClick={() => setWeekOffset((value) => value + 1)} disabled={weekOffset >= 0} aria-label="Semana seguinte">›</button>
        <button type="button" onClick={() => setWeekOffset(0)} disabled={weekOffset === 0}>Hoje</button>
      </div>
      <div className="habits-weekdays">{days.map((day) => <div key={day.key}><strong>{day.weekday}</strong><small>{day.date}</small></div>)}</div>
      <button type="button" className="habits-add" disabled title="A criação de hábitos ainda não foi portada">☷&nbsp; Adicionar um novo hábito</button>
      <div className="habits-disabled">⌄ &nbsp; Hábitos desativados (0)</div>
    </section>
  );
}
