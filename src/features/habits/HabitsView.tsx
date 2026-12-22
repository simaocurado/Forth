import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { localDayKey } from '../../lib/date';
import Icon from '../../components/Icon';
import { currentHabitStreak } from './habitStreak';

type Props = { todayDay: string };
type Habit = { id: string; title: string; icon: string; goal: number; enabled: boolean; weekdays: number[] };
type HabitEntry = { habitId: string; day: string; value: number };
const weekdayNames = ['DOM.', 'SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.'];
const habitIcons = [{ name: 'check_circle', label: 'Objetivo' }, { name: 'fitness_center', label: 'Exercício' }, { name: 'menu_book', label: 'Leitura' }, { name: 'water_drop', label: 'Água' }, { name: 'self_improvement', label: 'Bem-estar' }, { name: 'bedtime', label: 'Sono' }];

export default function HabitsView({ todayDay }: Props) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [entries, setEntries] = useState<HabitEntry[]>([]);
  const [streakEntries, setStreakEntries] = useState<HabitEntry[]>([]);
  const [editing, setEditing] = useState<Habit | null | 'new'>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [title, setTitle] = useState('');
  const [icon, setIcon] = useState('check_circle');
  const [goal, setGoal] = useState(1);
  const [enabled, setEnabled] = useState(true);
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!editing) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) setEditing(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [editing, busy]);
  const days = useMemo(() => {
    const [year, month, day] = todayDay.split('-').map(Number);
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(year, month - 1, day - 6 + weekOffset * 7 + index);
      return { key: localDayKey(date), weekday: weekdayNames[date.getDay()], date: String(date.getDate()).padStart(2, '0'), weekdayIndex: date.getDay() };
    });
  }, [todayDay, weekOffset]);
  const streakStart = useMemo(() => {
    const [year, month, day] = todayDay.split('-').map(Number);
    return localDayKey(new Date(year, month - 1, day - 365, 12));
  }, [todayDay]);
  useEffect(() => {
    let active = true;
    Promise.all([invoke<Habit[]>('list_habits'), invoke<HabitEntry[]>('list_habit_entries', { startDay: days[0].key, endDay: days[6].key }), invoke<HabitEntry[]>('list_habit_entries', { startDay: streakStart, endDay: todayDay })])
      .then(([nextHabits, nextEntries, nextStreakEntries]) => { if (active) { setHabits(nextHabits); setEntries(nextEntries); setStreakEntries(nextStreakEntries); } })
      .catch((cause) => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [days, streakStart, todayDay]);
  function openEditor(habit: Habit | 'new') {
    setEditing(habit); setTitle(habit === 'new' ? '' : habit.title);
    setConfirmDelete(false);
    setIcon(habit === 'new' ? 'check_circle' : habit.icon);
    setGoal(habit === 'new' ? 1 : habit.goal);
    setEnabled(habit === 'new' ? true : habit.enabled);
    setWeekdays(habit === 'new' ? [0, 1, 2, 3, 4, 5, 6] : habit.weekdays);
    setError(null);
  }
  async function saveHabit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || weekdays.length === 0 || busy) return;
    setBusy(true); setError(null);
    try {
      const saved = await invoke<Habit>('save_habit', { id: editing === 'new' ? null : editing?.id ?? null, title: title.trim(), icon: icon.trim() || 'check_circle', goal, enabled, weekdays });
      setHabits((current) => editing === 'new' ? [...current, saved] : current.map((item) => item.id === saved.id ? saved : item));
      setEditing(null);
    } catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  }
  async function changeDay(habit: Habit, day: string, value: number) {
    setBusy(true); setError(null);
    try {
      const saved = await invoke<HabitEntry>('set_habit_day', { habitId: habit.id, day, value });
      setEntries((current) => [...current.filter((item) => item.habitId !== habit.id || item.day !== day), saved]);
      if (day >= streakStart && day <= todayDay) setStreakEntries((current) => [...current.filter((item) => item.habitId !== habit.id || item.day !== day), saved]);
    } catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  }
  async function deleteHabit(id: string) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      await invoke<boolean>('delete_habit', { id });
      setHabits((current) => current.filter((item) => item.id !== id));
      setEntries((current) => current.filter((item) => item.habitId !== id));
      setStreakEntries((current) => current.filter((item) => item.habitId !== id));
      setEditing(null); setConfirmDelete(false);
    } catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  }
  const activeHabits = habits.filter((habit) => habit.enabled);
  return <section className="habits-view" aria-label="Hábitos">
    <div className="habits-navigation"><button type="button" onClick={() => setWeekOffset((value) => value - 1)} aria-label="Semana anterior">‹</button><span>{days[0].date}/{days[0].key.slice(5, 7)} - {days[6].date}/{days[6].key.slice(5, 7)}</span><button type="button" onClick={() => setWeekOffset((value) => value + 1)} disabled={weekOffset >= 0} aria-label="Semana seguinte">›</button><button type="button" onClick={() => setWeekOffset(0)} disabled={weekOffset === 0}>Hoje</button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {activeHabits.length === 0 ? <div className="habits-empty"><span className="habits-empty-icon" aria-hidden="true"><Icon name="heart_check" /></span><h2>{habits.length ? 'Os teus hábitos estão em pausa' : 'Começa com um pequeno hábito'}</h2><p>{habits.length ? 'Reativa um hábito abaixo ou cria um novo para voltares a acompanhar o teu progresso.' : 'Escolhe algo que queiras repetir. Podes marcar cada dia e acompanhar a tua sequência aqui.'}</p><button type="button" className="habits-add" onClick={() => openEditor('new')}><Icon name="add" />Adicionar hábito</button></div> : <><div className="habit-grid"><div className="habit-grid-header"><span>Hábito</span>{days.map((day) => <span key={day.key}><strong>{day.weekday}</strong><small>{day.date}</small></span>)}</div>
      {activeHabits.map((habit) => <div className="habit-grid-row" key={habit.id}><button type="button" className="habit-title" onClick={() => openEditor(habit)}><Icon name={habit.icon} /><span>{habit.title}<small className="habit-streak">Sequência recente: {currentHabitStreak(habit, streakEntries, todayDay)} dias</small></span></button>{days.map((day) => { const value = entries.find((entry) => entry.habitId === habit.id && entry.day === day.key)?.value ?? 0; const scheduled = habit.weekdays.includes(day.weekdayIndex); return <button key={day.key} type="button" className={value >= habit.goal ? 'done' : ''} disabled={busy || !scheduled || day.key > todayDay} title={scheduled ? `${value}/${habit.goal}` : 'Fora dos dias escolhidos'} onClick={() => void changeDay(habit, day.key, habit.goal === 1 ? value ? 0 : 1 : value + 1)}>{scheduled ? habit.goal === 1 ? value ? '✓' : '○' : `${value}/${habit.goal}` : '·'}</button>; })}</div>)}
    </div><button type="button" className="habits-add" onClick={() => openEditor('new')}><Icon name="add" />Adicionar hábito</button></>}
    {habits.some((habit) => !habit.enabled) && <div className="habits-disabled">Hábitos desativados ({habits.filter((habit) => !habit.enabled).length}) {habits.filter((habit) => !habit.enabled).map((habit) => <button key={habit.id} type="button" onClick={() => openEditor(habit)}>{habit.title}</button>)}</div>}
    {editing && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setEditing(null); }}><form className="habit-editor" role="dialog" aria-modal="true" aria-label="Configurar hábito" onSubmit={(event) => void saveHabit(event)}>
      <h2>{editing === 'new' ? 'Adicionar hábito' : 'Configurar hábito'}</h2>
      {error && <p className="error" role="alert">{error}</p>}
      <label>Título<input autoFocus value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} /></label>
      <div className="habit-icon-field"><span>Ícone</span><div className="habit-icon-options" role="group" aria-label="Ícone do hábito">{habitIcons.map((choice) => <button key={choice.name} type="button" className={icon === choice.name ? 'selected' : ''} aria-pressed={icon === choice.name} aria-label={choice.label} title={choice.label} onClick={() => setIcon(choice.name)}><Icon name={choice.name} /></button>)}{!habitIcons.some((choice) => choice.name === icon) && <span className="habit-custom-icon" title="Ícone atual"><Icon name={icon} /></span>}</div></div>
      <label>Objetivo diário<input type="number" min="1" max="9999" value={goal} onChange={(event) => setGoal(Number(event.target.value))} /></label>
      <label><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Ativado</label>
      <fieldset><legend>Dias da semana</legend>{weekdayNames.map((name, index) => <label key={name}><input type="checkbox" checked={weekdays.includes(index)} onChange={() => setWeekdays((current) => current.includes(index) ? current.filter((day) => day !== index) : [...current, index].sort())} />{name}</label>)}</fieldset>
      {editing !== 'new' && <div className="habit-delete">{confirmDelete ? <><span>Apagar este hábito e todos os seus registos?</span><button type="button" disabled={busy} onClick={() => void deleteHabit(editing.id)}>Confirmar eliminação</button><button type="button" onClick={() => setConfirmDelete(false)}>Manter</button></> : <button type="button" onClick={() => setConfirmDelete(true)}>Eliminar hábito…</button>}</div>}
      <div className="habit-editor-actions"><button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancelar</button><button type="submit" disabled={busy || !title.trim() || weekdays.length === 0}>{busy ? 'A guardar…' : editing === 'new' ? 'Criar hábito' : 'Guardar'}</button></div>
    </form></div>}
  </section>;
}
