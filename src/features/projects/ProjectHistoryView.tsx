import { useMemo, useState } from 'react';
import Icon from '../../components/Icon';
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
  const activeMonths = summary.months.filter((month) => month.days > 0);

  async function copyCsv() {
    setCopyStatus(null);
    try {
      await navigator.clipboard.writeText(['Dia,Tarefas,Tempo (ms)', ...history.map((entry) => `${entry.day},${entry.taskCount},${entry.ms}`)].join('\n'));
      setCopyStatus('CSV copiado para a área de transferência.');
    } catch (cause) {
      setCopyStatus(`Não foi possível copiar: ${String(cause)}`);
    }
  }

  return (
    <div className="project-panel-body project-report">
      <div className="project-report-toolbar">
        <label className="project-report-year" htmlFor="project-report-year"><span>Ano</span><select id="project-report-year" value={year} onChange={(event) => { setYear(Number(event.target.value)); setCopyStatus(null); }}>{years.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <button type="button" className="project-action" onClick={() => void copyCsv()}><Icon name="content_copy" />Copiar CSV</button>
      </div>
      {copyStatus && <p className="project-report-status" role="status">{copyStatus}</p>}

      {mode === 'history' ? (
        <>
          <div className="project-report-stats">
            <div><span>Meses ativos</span><strong>{activeMonths.length}</strong></div>
            <div><span>Dias trabalhados</span><strong>{summary.days}</strong></div>
            <div><span>Tempo registado</span><strong>{formatDuration(summary.ms)}</strong></div>
          </div>
          {summary.days === 0 ? (
            <div className="project-panel-empty"><span><Icon name="history" /></span><h3>Sem tempo registado em {year}</h3><p>Quando registares tempo em tarefas deste projeto, o histórico aparece aqui.</p></div>
          ) : (
            <>
              <h3 className="project-report-heading">Por mês</h3>
              <div className="project-report-months">
                {activeMonths.map((month, index) => (
                  <details className="project-report-month" key={month.month} open={index === 0}>
                    <summary><span>{monthNames[month.month - 1]}<small>{month.days} {month.days === 1 ? 'dia' : 'dias'} · {formatDuration(month.ms)}</small></span><Icon name="expand_more" /></summary>
                    <div className="project-report-table-wrap">
                      <table>
                        <thead><tr><th>Dia</th><th>Tarefas</th><th>Tempo</th></tr></thead>
                        <tbody>
                          {history.filter((entry) => entry.day.startsWith(`${year}-${String(month.month).padStart(2, '0')}`) && entry.ms > 0).map((entry) => (
                            <tr key={entry.day}><td>{entry.day.slice(8, 10)}/{entry.day.slice(5, 7)}</td><td>{entry.taskCount}</td><td>{formatDuration(entry.ms)}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                ))}
              </div>
              <h3 className="project-report-heading">Por semana</h3>
              <div className="project-report-weeks">
                {summary.weeks.map((week) => (
                  <div key={week.start}>
                    <span>Semana de {week.start.slice(8, 10)}/{week.start.slice(5, 7)}</span>
                    <span>{week.days} {week.days === 1 ? 'dia' : 'dias'} · {formatDuration(week.ms)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <dl className="project-metrics-list">
            <div><dt>Tempo gasto em {year}</dt><dd>{formatDuration(summary.ms)}</dd></div>
            <div><dt>Tarefas atuais</dt><dd>{doneCount} / {taskCount}<small>concluídas / total</small></dd></div>
            <div><dt>Dias trabalhados em {year}</dt><dd>{summary.days}</dd></div>
            <div><dt>Tempo médio por dia</dt><dd>{summary.days ? formatDuration(Math.round(summary.ms / summary.days)) : '—'}</dd></div>
          </dl>
          <section className="project-heatmap-card">
            <header><div><Icon name="insights" /><h3>Mapa de calor de atividade</h3></div><span>{year}</span></header>
            <div className="project-heatmap-scroll">
              <div className="project-heatmap" role="img" aria-label={`Atividade do projeto em ${year}, ${summary.days} dias com tempo registado`}>
                {heatmap.map((cell) => <span key={cell.day} className={cell.inYear ? '' : 'outside'} style={cell.ms > 0 ? { backgroundColor: `color-mix(in srgb, var(--accent) ${Math.max(28, Math.round(cell.ms / maxMs * 100))}%, var(--theme-control))` } : undefined} title={`${cell.day}: ${formatDuration(cell.ms)}`} />)}
              </div>
            </div>
            <p className="project-heatmap-legend">Menos <span /> <span /> <span /> <span /> Mais</p>
          </section>
        </>
      )}
    </div>
  );
}
