import { useState } from 'react';

export type ThemePreference = 'system' | 'dark' | 'light';

type Props = {
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  onExportBackup: () => void;
  onOpenBackups: () => void;
  onOpenTagsManager: () => void;
  backupStatus: string | null;
};

const themeOptions: { value: ThemePreference; icon: string; label: string }[] = [
  { value: 'system', icon: '▣', label: 'Sistema' },
  { value: 'dark', icon: '☾', label: 'Escuro' },
  { value: 'light', icon: '☼', label: 'Luz' },
];

export default function SettingsView({ theme, onThemeChange, onExportBackup, onOpenBackups, onOpenTagsManager, backupStatus }: Props) {
  const [query, setQuery] = useState('');
  const showAppearance = !query.trim() || 'geral aspeto modo escuro sistema luz tema'.includes(query.trim().toLocaleLowerCase('pt-PT'));

  return (
    <section className="settings-view" aria-label="Configurações globais">
      <label className="settings-search">
        <span aria-hidden="true">⌕</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar definições" aria-label="Pesquisar definições" />
      </label>
      <div className="settings-tabs" aria-label="Secções de configurações"><span className="active" aria-current="page" title="Geral">⚙</span></div>
      <div className="settings-content">
        {showAppearance ? (
          <>
            <h2>Geral</h2>
            <div className="settings-card">
              <h3>Aspeto</h3>
              <div className="settings-row">
                <span>Modo escuro</span>
                <div className="theme-choice" role="group" aria-label="Modo de cor">
                  {themeOptions.map((option) => (
                    <button key={option.value} type="button" className={theme === option.value ? 'active' : ''} onClick={() => onThemeChange(option.value)} aria-pressed={theme === option.value}>
                      <span aria-hidden="true">{option.icon}</span> {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="settings-row"><span>Tema (experimental)</span><span className="settings-static-control">Default</span></div>
              <div className="settings-row"><span>Papel de parede</span><span className="settings-static-control">Sem papel de parede</span></div>
            </div>
            <div className="settings-card settings-features">
              <h3>Funcionalidades da Aplicação</h3>
              <div><strong>▣ &nbsp; Planeador</strong><small>Vista de dias e tarefas agendadas · parcial</small></div>
              <div><strong>◷ &nbsp; Horário</strong><small>Vista semanal de tarefas com hora · parcial</small></div>
              <div><strong>♡ &nbsp; Hábitos</strong><small>Estrutura visual · modelo de dados pendente</small></div>
            </div>
            <div className="settings-card settings-data">
              <h3>Dados locais</h3>
              <button type="button" onClick={onExportBackup}>Exportar backup</button>
              <button type="button" onClick={onOpenBackups}>Backups…</button>
              <button type="button" onClick={onOpenTagsManager}>Gerir etiquetas…</button>
              {backupStatus && <p role="status">{backupStatus}</p>}
            </div>
          </>
        ) : <p className="settings-no-results">Sem definições para “{query}”.</p>}
      </div>
    </section>
  );
}
