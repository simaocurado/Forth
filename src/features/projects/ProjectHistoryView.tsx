import { useMemo, useState } from 'react';
import { formatDuration } from '../../lib/date';
import { projectYearHeatmap, projectYearSummary, type ProjectHistoryDay } from './projectHistory';

type Props = {
  mode: 'history' | 'metrics';
  history: ProjectHistoryDay[];
  taskCount: number;
  doneCount: number;
};

const monthNames = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export default function ProjectHistoryView({ mode, history, taskCount, doneCount }: Props) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const years = useMemo(() => [...new Set([new Date().getFullYear(), ...history.map((entry) => Number(entry.day.slice(0, 4)))])].sort((a, b) => b - a), [history]);
  const summary = useMemo(() => projectYearSummary(history, year), [history, year]);
  const heatmap = useMemo(() => projectYearHeatmap(history, year), [history, year]);
  const maxMs = Math.max(1, ...heatmap.map((cell) => cell.ms));

  async function copyCsv() {
    setCopyStatus(null);
    try {
      await navigator.clipboard.writeText(['Dia,Tarefas,Tempo (ms)', ...history.map((entry) => `${entry.day},${entry.taskCount},${entry.ms}`)].join('\n'));
      setCopyStatus('CSV copiado para a área de transferência.');
    } catch (cause) {
      setCopyStatus(`Não foi possível copiar: ${String(cause)}`);
    }
  }

  return <div className="project-panel-body project-report">
    <div className="project-report-toolbar"><label>Ano <select value={year} onChange={(event) => setYear(Number(event.target.value))}>{years.map((value) => <option key={value} value={value}>{value}</option>)}</select></label><button type="button" onClick={() => void copyCsv()}>Copiar CSV</button></div>
    {copyStatus && <p role="status">{copyStatus}</p>}
    {mode === 'history' ? <>
      <div className="project-report-summary"><strong>{year}</strong><span>{summary.months.filter((month) => month.days > 0).length} meses · {summary.days} dias trabalhados · {formatDuration(summary.ms)}</span></div>
      {summary.days === 0 ? <p>Sem tempo registado neste ano.</p> : <>
        {summary.months.filter((month) => month.days > 0).map((month) => <details className="project-report-month" key={month.month}><summary>{monthNames[month.month - 1]} <span>{month.days} dias · {formatDuration(month.ms)}</span></summary><table><thead><tr><th>Dia</th><th>Tarefas</th><th>Tempo</th></tr></thead><tbody>{history.filter((entry) => entry.day.startsWith(`${year}-${String(month.month).padStart(2, '0')}`) && entry.ms > 0).map((entry) => <tr key={entry.day}><td>{entry.day}</td><td>{entry.taskCount}</td><td>{formatDuration(entry.ms)}</td></tr>)}</tbody></table></details>)}
        <h3>Semanas</h3><div className="project-report-weeks">{summary.weeks.map((week) => <div key={week.start}><span>Semana de {week.start}</span><span>{week.days} dias · {formatDuration(week.ms)}</span></div>)}</div>
      </>}
    </> : <>
      <dl className="project-metrics-list"><div><dt>Tempo gasto em {year}</dt><dd>{formatDuration(summary.ms)}</dd></div><div><dt>Tarefas atuais (concluídas / total)</dt><dd>{doneCount} / {taskCount}</dd></div><div><dt>Dias trabalhados em {year}</dt><dd>{summary.days}</dd></div><div><dt>Tempo médio por dia trabalhado</dt><dd>{summary.days ? formatDuration(Math.round(summary.ms / summary.days)) : '—'}</dd></div></dl>
      <h3>Mapa de calor de atividade</h3><div className="project-heatmap-scroll"><div className="project-heatmap" role="img" aria-label={`Atividade do projeto em ${year}, ${summary.days} dias com tempo registado`}>{heatmap.map((cell) => <span key={cell.day} className={cell.inYear ? '' : 'outside'} style={cell.ms > 0 ? { backgroundColor: `color-mix(in srgb, var(--accent) ${Math.max(28, Math.round(cell.ms / maxMs * 100))}%, var(--theme-control))` } : undefined} title={`${cell.day}: ${formatDuration(cell.ms)}`} />)}</div></div><p className="project-heatmap-legend">Menos <span /> <span /> <span /> <span /> Mais</p>
    </>}
  </div>;
}
