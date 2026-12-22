import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Icon from '../../components/Icon';
import {
  applyPomodoroIntervals,
  completePomodoroPhase,
  DEFAULT_POMODORO_INTERVALS,
  POMODORO_LIMITS,
  pomodoroDuration,
  pomodoroRemaining,
  readPomodoroIntervals,
  readPomodoroState,
  validPomodoroIntervals,
  type PomodoroIntervals,
  type PomodoroMode,
} from './pomodoro';
import { playPomodoroSound, preparePomodoroSound } from './pomodoroSound';

const SESSION_KEY = 'forth-pomodoro-v1';
const INTERVALS_KEY = 'forth-pomodoro-intervals-v1';
const modes: { mode: PomodoroMode; label: string }[] = [
  { mode: 'focus', label: 'Foco' },
  { mode: 'shortBreak', label: 'Pausa curta' },
  { mode: 'longBreak', label: 'Pausa longa' },
];

function clockText(milliseconds: number): string {
  const seconds = Math.ceil(milliseconds / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function intervalDraft(intervals: PomodoroIntervals): Record<PomodoroMode, string> {
  return {
    focus: String(intervals.focus),
    shortBreak: String(intervals.shortBreak),
    longBreak: String(intervals.longBreak),
  };
}

export default function PomodoroView({ active, onNotice, onOpen }: { active: boolean; onNotice: (message: string) => void; onOpen: () => void }) {
  const [intervals, setIntervals] = useState(() => readPomodoroIntervals(localStorage.getItem(INTERVALS_KEY)));
  const [draft, setDraft] = useState(() => intervalDraft(intervals));
  const [session, setSession] = useState(() => readPomodoroState(localStorage.getItem(SESSION_KEY), Date.now(), intervals));
  const [now, setNow] = useState(Date.now);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsTrigger = useRef<HTMLButtonElement>(null);

  useEffect(() => { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); }, [session]);
  useEffect(() => { localStorage.setItem(INTERVALS_KEY, JSON.stringify(intervals)); }, [intervals]);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', tick); };
  }, []);
  useEffect(() => {
    if (session.endsAt === null || now < session.endsAt) return;
    const next = completePomodoroPhase(session, now, intervals);
    if (next === session) return;
    playPomodoroSound();
    setSession(next);
    onNotice(session.mode === 'focus' ? 'Foco concluído. A pausa está pronta.' : 'Pausa terminada. O próximo foco está pronto.');
  }, [now, session, intervals, onNotice]);
  useEffect(() => {
    if (session.endsAt === null) return;
    const prime = () => preparePomodoroSound();
    window.addEventListener('pointerdown', prime, { once: true, capture: true });
    window.addEventListener('keydown', prime, { once: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', prime, true);
      window.removeEventListener('keydown', prime, true);
    };
  }, [session.endsAt]);
  useEffect(() => { if (!active) setSettingsOpen(false); }, [active]);

  const remaining = pomodoroRemaining(session, now);
  const running = session.endsAt !== null;
  const currentLabel = modes.find((item) => item.mode === session.mode)?.label ?? 'Foco';
  const progress = `${Math.max(0, Math.min(100, (1 - remaining / session.durationMs) * 100))}%`;
  const dirty = modes.some(({ mode }) => draft[mode] !== String(intervals[mode]));
  const sessionStatus = running ? 'A decorrer' : remaining < session.durationMs ? 'Em pausa' : 'Pronto a iniciar';
  const showFloatingTimer = !active && (running || remaining < session.durationMs);
  const cycleCount = session.mode === 'longBreak' ? 4 : session.completedFocus % 4;

  function toggle() {
    const moment = Date.now();
    if (session.endsAt === null) preparePomodoroSound();
    setNow(moment);
    setSession((current) => current.endsAt === null
      ? { ...current, endsAt: moment + current.remainingMs }
      : { ...current, remainingMs: pomodoroRemaining(current, moment), endsAt: null });
  }

  function choose(mode: PomodoroMode) {
    const durationMs = pomodoroDuration(mode, intervals);
    setSession((current) => current.mode === mode ? current : { ...current, mode, durationMs, remainingMs: durationMs, endsAt: null });
  }

  function reset() {
    setSession((current) => {
      const durationMs = pomodoroDuration(current.mode, intervals);
      return { ...current, durationMs, remainingMs: durationMs, endsAt: null };
    });
  }

  function nextPhase() {
    setSession((current) => {
      const mode: PomodoroMode = current.mode === 'focus' ? 'shortBreak' : 'focus';
      const durationMs = pomodoroDuration(mode, intervals);
      return { ...current, mode, durationMs, remainingMs: durationMs, endsAt: null };
    });
  }

  function openSettings() {
    setDraft(intervalDraft(intervals));
    setFeedback(null);
    setSettingsOpen(true);
  }

  function closeSettings() {
    setSettingsOpen(false);
    requestAnimationFrame(() => settingsTrigger.current?.focus());
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape') { event.preventDefault(); closeSettings(); return; }
    if (event.key !== 'Tab') return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'));
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }

  function saveIntervals(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      focus: Number(draft.focus),
      shortBreak: Number(draft.shortBreak),
      longBreak: Number(draft.longBreak),
    };
    if (!validPomodoroIntervals(next)) {
      setFeedback('Introduz minutos inteiros dentro dos limites indicados.');
      return;
    }
    setIntervals(next);
    setSession((current) => applyPomodoroIntervals(current, next));
    onNotice('Intervalos do Pomodoro guardados.');
    closeSettings();
  }

  return <>
  <section className="pomodoro-view" aria-label="Pomodoro" hidden={!active}>
    <div className="pomodoro-intro"><div className="pomodoro-intro-head"><span>FOCO E PAUSA</span><button ref={settingsTrigger} type="button" className="pomodoro-open-settings" onClick={openSettings} aria-haspopup="dialog" aria-expanded={settingsOpen} aria-controls="pomodoro-settings-dialog"><Icon name="tune" />Intervalos</button></div><p>Escolhe uma fase e começa quando estiveres pronto.</p></div>
    <div className="pomodoro-modes" role="group" aria-label="Tipo de sessão">
      {modes.map((item) => <button key={item.mode} type="button" className={session.mode === item.mode ? 'selected' : ''} onClick={() => choose(item.mode)} aria-pressed={session.mode === item.mode}><span>{item.label}</span><strong>{intervals[item.mode]} min</strong></button>)}
    </div>
    <div className="pomodoro-session">
      <div className="pomodoro-session-heading"><span className={running ? 'pomodoro-status is-running' : 'pomodoro-status'}><i aria-hidden="true" />{sessionStatus}</span><span>{currentLabel}</span></div>
      <div className="pomodoro-clock" role="timer" aria-label={`${currentLabel}: ${clockText(remaining)} restantes`}>{clockText(remaining)}</div>
      <div className="pomodoro-progress" role="progressbar" aria-label="Progresso da sessão" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((1 - remaining / session.durationMs) * 100)}><span style={{ width: progress }} /></div>
      <div className="pomodoro-actions">
        <button type="button" className="primary" onClick={toggle}><Icon name={running ? 'pause' : 'play_arrow'} />{running ? 'Pausar' : session.mode === 'focus' ? 'Iniciar foco' : 'Iniciar pausa'}</button>
        <button type="button" className="secondary" onClick={reset} title="Reiniciar a fase atual"><Icon name="restart_alt" />Reiniciar</button>
        <button type="button" className="secondary" onClick={nextPhase} title="Passar à próxima fase"><Icon name="skip_next" />Avançar</button>
      </div>
      <p className="pomodoro-cycle" aria-live="polite">{session.completedFocus} {session.completedFocus === 1 ? 'sessão de foco concluída' : 'sessões de foco concluídas'} <span>·</span> {cycleCount} de 4 até à pausa longa</p>
    </div>
    {settingsOpen && <div className="dialog-backdrop" onClick={(event) => { if (event.target === event.currentTarget) closeSettings(); }}><form id="pomodoro-settings-dialog" className="confirm-dialog pomodoro-dialog" role="dialog" aria-modal="true" aria-labelledby="pomodoro-dialog-title" aria-describedby="pomodoro-dialog-description" onSubmit={saveIntervals} onKeyDown={handleDialogKeyDown}>
      <div className="pomodoro-dialog-head"><span className="pomodoro-dialog-icon"><Icon name="tune" /></span><div><h2 id="pomodoro-dialog-title">Intervalos do Pomodoro</h2><p id="pomodoro-dialog-description">Define a duração de cada fase em minutos. A sessão em curso mantém o tempo restante.</p></div><button type="button" onClick={closeSettings} aria-label="Fechar intervalos" title="Fechar"><Icon name="close" /></button></div>
      <div className="pomodoro-fields">
        {modes.map(({ mode, label }, index) => <label key={mode} htmlFor={`pomodoro-${mode}`}><span className="pomodoro-field-label">{label}<small>{POMODORO_LIMITS[mode].min}–{POMODORO_LIMITS[mode].max}</small></span><span className="pomodoro-number"><input id={`pomodoro-${mode}`} autoFocus={index === 0} type="number" min={POMODORO_LIMITS[mode].min} max={POMODORO_LIMITS[mode].max} step="1" required value={draft[mode]} onChange={(event) => { setDraft((current) => ({ ...current, [mode]: event.target.value })); setFeedback(null); }} /><small>min</small></span></label>)}
      </div>
      <button type="button" className="pomodoro-reset-defaults" onClick={() => { setDraft(intervalDraft(DEFAULT_POMODORO_INTERVALS)); setFeedback(null); }}>Repor 25 / 5 / 15 min</button>
      {feedback && <p className="pomodoro-dialog-error" role="alert">{feedback}</p>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={closeSettings}>Cancelar</button><button type="submit" className="primary" disabled={!dirty}>Guardar intervalos</button></div>
    </form></div>}
  </section>
  {showFloatingTimer && <div className="pomodoro-float" role="group" aria-label={`Pomodoro: ${currentLabel}, ${clockText(remaining)} restantes, ${running ? 'a decorrer' : 'em pausa'}`}>
    <button type="button" className="pomodoro-float-main" onClick={onOpen} title="Abrir Pomodoro" aria-label={`Abrir Pomodoro — ${currentLabel}, ${clockText(remaining)} restantes`}>
      <span className="pomodoro-float-icon"><Icon name="timelapse" /></span>
      <span className="pomodoro-float-text"><strong>{clockText(remaining)}</strong><small>{currentLabel}</small></span>
    </button>
    <button type="button" className="pomodoro-float-action" onClick={toggle} title={running ? 'Pausar' : 'Continuar'} aria-label={running ? 'Pausar Pomodoro' : 'Continuar Pomodoro'}><Icon name={running ? 'pause' : 'play_arrow'} /></button>
    <span className="pomodoro-float-progress" aria-hidden="true"><span style={{ width: progress }} /></span>
  </div>}
  </>;
}
