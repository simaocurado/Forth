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
const shortMonthNames = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function shortDate(day: string): string {
  const [, month, date] = day.split('-');
  return `${date}/${month}`;
}

export default function ProjectHistoryView({ mode, history, taskCount, doneCount }: Props) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [copyStatus, setCopyStatus] = useState<{ message: string; error: boolean } | null>(null);
  const years = useMemo(() => [...new Set([new Date().getFullYear(), ...history.map((entry) => Number(entry.day.slice(0, 4)))])].sort((a, b) => b - a), [history]);
  const summary = useMemo(() => projectYearSummary(history, year), [history, year]);
  const heatmap = useMemo(() => projectYearHeatmap(history, year), [history, year]);
  const maxMs = Math.max(1, ...heatmap.map((cell) => cell.ms));
  const activeMonths = summary.months.filter((month) => month.days > 0);
  const maxMonthMs = Math.max(1, ...summary.months.map((month) => month.ms));
  const maxWeekMs = Math.max(1, ...summary.weeks.map((week) => week.ms));
  const averageMs = summary.days ? Math.round(summary.ms / summary.days) : 0;

  async function copyCsv() {
    setCopyStatus(null);
    try {
      await navigator.clipboard.writeText(['Dia,Tarefas,Tempo (ms)', ...history.map((entry) => `${entry.day},${entry.taskCount},${entry.ms}`)].join('\n'));
      setCopyStatus({ message: 'CSV copiado para a área de transferência.', error: false });
    } catch (cause) {
      setCopyStatus({ message: `Não foi possível copiar: ${String(cause)}`, error: true });
    }
  }

  const toolbar = (
    <div className="project-report-toolbar">
      <div className="project-report-intro">
        <span className="project-report-eyebrow">{mode === 'history' ? 'Histórico' : 'Métricas'}</span>
        <strong>{mode === 'history' ? 'Tempo por mês e semana' : 'Resumo anual'}</strong>
        <small>{mode === 'history' ? 'Consulta o tempo registado neste projeto ao longo do ano.' : 'Totais do ano e mapa de atividade diária.'}</small>
      </div>
      <div className="project-report-toolbar-actions">
        <label className="project-report-year" htmlFor="project-report-year">
          <Icon name="calendar_month" />
          <select id="project-report-year" value={year} onChange={(event) => { setYear(Number(event.target.value)); setCopyStatus(null); }}>
            {years.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <Icon name="expand_more" />
        </label>
        <button type="button" className="project-action" onClick={() => void copyCsv()}><Icon name="content_copy" />Copiar CSV</button>
      </div>
    </div>
  );

  return (
    <div className="project-panel-body project-report">
      {toolbar}
      {copyStatus && (
        <p className={copyStatus.error ? 'project-report-status is-error' : 'project-report-status'} role="status">
          <Icon name={copyStatus.error ? 'error' : 'check_circle'} />{copyStatus.message}
        </p>
      )}

      {mode === 'history' ? (
        <>
          <div className="project-report-stats">
            <div className="project-report-stat">
              <span className="project-report-stat-icon"><Icon name="calendar_month" /></span>
              <div><span>Meses ativos</span><strong>{activeMonths.length}<small> de 12</small></strong></div>
            </div>
            <div className="project-report-stat">
              <span className="project-report-stat-icon"><Icon name="event_available" /></span>
              <div><span>Dias trabalhados</span><strong>{summary.days}</strong></div>
            </div>
            <div className="project-report-stat">
              <span className="project-report-stat-icon"><Icon name="timer" /></span>
              <div><span>Tempo registado</span><strong>{formatDuration(summary.ms)}</strong></div>
            </div>
            <div className="project-report-stat">
              <span className="project-report-stat-icon"><Icon name="avg_pace" /></span>
              <div><span>Média por dia</span><strong>{summary.days ? formatDuration(averageMs) : '—'}</strong></div>
            </div>
          </div>

          {summary.days === 0 ? (
            <div className="project-panel-empty">
              <span><Icon name="history" /></span>
              <h3>Sem tempo registado em {year}</h3>
              <p>Quando registares tempo em tarefas deste projeto, o histórico aparece aqui.</p>
            </div>
          ) : (
            <>
              <section className="project-report-chart-card" aria-label={`Distribuição mensal de ${year}`}>
                <div className="project-report-card-head">
                  <span className="project-report-card-icon"><Icon name="bar_chart" /></span>
                  <div><h3>Distribuição mensal</h3><p>Tempo registado em cada mês de {year}.</p></div>
                  <span className="project-report-chart-total">{formatDuration(summary.ms)}</span>
                </div>
                <div className="project-report-chart">
                  {summary.months.map((month) => {
                    const height = month.ms > 0 ? Math.max(7, Math.round(month.ms / maxMonthMs * 100)) : 0;
                    return (
                      <div
                        key={month.month}
                        className={month.ms > 0 ? 'project-report-bar is-active' : 'project-report-bar'}
                        title={`${monthNames[month.month - 1]} de ${year}: ${formatDuration(month.ms)} · ${month.days} ${month.days === 1 ? 'dia' : 'dias'}`}
                      >
                        <span className="project-report-bar-track"><span style={{ height: `${height}%` }} /></span>
                        <small>{shortMonthNames[month.month - 1]}</small>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="project-report-section">
                <div className="project-report-section-head">
                  <div><h3>Por mês</h3><p>Detalhe diário dos meses com atividade.</p></div>
                  <span className="project-report-section-count">{activeMonths.length} {activeMonths.length === 1 ? 'mês' : 'meses'}</span>
                </div>
                <div className="project-report-months">
                  {activeMonths.map((month, index) => {
                    const monthKey = `${year}-${String(month.month).padStart(2, '0')}`;
                    const monthEntries = history.filter((entry) => entry.day.startsWith(monthKey) && entry.ms > 0);
                    const monthMax = Math.max(1, ...monthEntries.map((entry) => entry.ms));
                    const share = summary.ms > 0 ? Math.round(month.ms / summary.ms * 100) : 0;
                    return (
                      <details className="project-report-month" key={month.month} open={index === 0}>
                        <summary>
                          <span className="project-report-month-name"><strong>{monthNames[month.month - 1]}</strong><small>{month.days} {month.days === 1 ? 'dia' : 'dias'} · {formatDuration(month.ms)}</small></span>
                          <span className="project-report-month-share">
                            <span>{share}%</span>
                            <span className="project-report-mini-bar"><i style={{ width: `${Math.max(4, share)}%` }} /></span>
                          </span>
                          <Icon name="expand_more" />
                        </summary>
                        <div className="project-report-month-body">
                          <ul className="project-report-days">
                            {monthEntries.map((entry) => {
                              const [, monthPart, dayPart] = entry.day.split('-');
                              const barWidth = Math.max(6, Math.round(entry.ms / monthMax * 100));
                              return (
                                <li key={entry.day}>
                                  <span className="project-report-day-date"><strong>{dayPart}</strong><small>{shortMonthNames[Number(monthPart) - 1]}</small></span>
                                  <span className="project-report-day-info">
                                    <span>{entry.taskCount} {entry.taskCount === 1 ? 'tarefa' : 'tarefas'}</span>
                                    <span className="project-report-day-bar"><i style={{ width: `${barWidth}%` }} /></span>
                                  </span>
                                  <strong className="project-report-day-duration">{formatDuration(entry.ms)}</strong>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </details>
                    );
                  })}
                </div>
              </section>

              <section className="project-report-section">
                <div className="project-report-section-head">
                  <div><h3>Por semana</h3><p>Semanas com tempo registado, da mais recente para a mais antiga.</p></div>
                  <span className="project-report-section-count">{summary.weeks.length} {summary.weeks.length === 1 ? 'semana' : 'semanas'}</span>
                </div>
                <div className="project-report-weeks">
                  {summary.weeks.map((week) => {
                    const barWidth = Math.max(6, Math.round(week.ms / maxWeekMs * 100));
                    return (
                      <div key={week.start} className="project-report-week">
                        <span className="project-report-week-icon"><Icon name="date_range" /></span>
                        <span className="project-report-week-text">
                          <strong>Semana de {shortDate(week.start)}</strong>
                          <small>{week.days} {week.days === 1 ? 'dia' : 'dias'} · {week.taskCount} {week.taskCount === 1 ? 'tarefa' : 'tarefas'}</small>
                        </span>
                        <span className="project-report-week-value">
                          <strong>{formatDuration(week.ms)}</strong>
                          <span className="project-report-mini-bar"><i style={{ width: `${barWidth}%` }} /></span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </>
      ) : (
        <>
          <div className="project-report-stats">
            <div className="project-report-stat">
              <span className="project-report-stat-icon"><Icon name="timer" /></span>
              <div><span>Tempo gasto em {year}</span><strong>{formatDuration(summary.ms)}</strong></div>
            </div>
            <div className="project-report-stat">
              <span className="project-report-stat-icon"><Icon name="task_alt" /></span>
              <div><span>Tarefas atuais</span><strong>{doneCount} / {taskCount}<small> concluídas</small></strong></div>
            </div>
            <div className="project-report-stat">
              <span className="project-report-stat-icon"><Icon name="event_available" /></span>
              <div><span>Dias trabalhados em {year}</span><strong>{summary.days}</strong></div>
            </div>
            <div className="project-report-stat">
              <span className="project-report-stat-icon"><Icon name="avg_pace" /></span>
              <div><span>Tempo médio por dia</span><strong>{summary.days ? formatDuration(averageMs) : '—'}</strong></div>
            </div>
          </div>
          <section className="project-heatmap-card">
            <div className="project-report-card-head">
              <span className="project-report-card-icon"><Icon name="insights" /></span>
              <div><h3>Mapa de calor de atividade</h3><p>Intensidade do tempo registado ao longo de {year}.</p></div>
              <span className="project-report-chart-total">{year}</span>
            </div>
            <div className="project-heatmap-scroll">
              <div className="project-heatmap" role="img" aria-label={`Atividade do projeto em ${year}, ${summary.days} dias com tempo registado`}>
                {heatmap.map((cell) => <span key={cell.day} className={cell.inYear ? '' : 'outside'} style={cell.ms > 0 ? { backgroundColor: `color-mix(in srgb, var(--accent) ${Math.max(28, Math.round(cell.ms / maxMs * 100))}%, var(--theme-control))` } : undefined} title={`${cell.day}: ${formatDuration(cell.ms)}`} />)}
              </div>
            </div>
            {summary.days === 0 && <p className="project-heatmap-empty">Sem tempo registado em {year}. Os dias com atividade aparecem destacados aqui.</p>}
            <div className="project-heatmap-footer">
              <span>{summary.days} {summary.days === 1 ? 'dia ativo' : 'dias ativos'} · {formatDuration(summary.ms)}</span>
              <p className="project-heatmap-legend">Menos <span /> <span /> <span /> <span /> Mais</p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
