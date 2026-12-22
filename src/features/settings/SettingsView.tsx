import { useState, type RefObject } from 'react';

export type ThemePreference = 'system' | 'dark' | 'light';

type Props = {
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  completionSoundEnabled: boolean;
  onCompletionSoundChange: (enabled: boolean) => void;
  onExportBackup: () => void;
  onOpenBackups: () => void;
  onOpenTagsManager: () => void;
  onToggleTags: () => void;
  tagsButtonRef: RefObject<HTMLButtonElement | null>;
  tagsMenuOpen: boolean;
  tagCount: number;
  backupStatus: string | null;
};

const themeOptions: { value: ThemePreference; icon: string; label: string }[] = [
  { value: 'system', icon: '▣', label: 'Sistema' },
  { value: 'dark', icon: '☾', label: 'Escuro' },
  { value: 'light', icon: '☼', label: 'Luz' },
];

export default function SettingsView({ theme, onThemeChange, completionSoundEnabled, onCompletionSoundChange, onExportBackup, onOpenBackups, onOpenTagsManager, onToggleTags, tagsButtonRef, tagsMenuOpen, tagCount, backupStatus }: Props) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLocaleLowerCase('pt-PT');
  const showAppearance = !search || 'geral aspeto modo escuro sistema luz tema'.includes(search);
  const showData = !search || 'dados locais exportar backup backups'.includes(search);
  const showTags = !search || 'etiquetas tags criar gerir organizar tarefas'.includes(search);
  const showTaskFeedback = !search || 'tarefas conclusão som plim'.includes(search);

  return (
    <section className="settings-view" aria-label="Configurações globais">
      <label className="settings-search">
        <span aria-hidden="true">⌕</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar definições" aria-label="Pesquisar definições" />
      </label>
      <div className="settings-tabs" aria-label="Secções de configurações"><span className="active" aria-current="page" title="Geral">⚙</span></div>
      <div className="settings-content">
        {showAppearance || showData || showTags || showTaskFeedback ? (
          <>
            <h2>Geral</h2>
            {showAppearance && <div className="settings-card">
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
            </div>}
            {showTags && <div className="settings-card settings-tags"><h3>Etiquetas</h3><p>Encontra as etiquetas, abre as tarefas associadas e gere os nomes.</p><div className="settings-tags-actions"><button type="button" ref={tagsButtonRef} onClick={onToggleTags} aria-haspopup="dialog" aria-expanded={tagsMenuOpen} aria-controls="settings-tags-menu">Ver etiquetas <span>{tagCount}</span></button><button type="button" onClick={onOpenTagsManager}>Gerir etiquetas…</button></div></div>}
            {showTaskFeedback && <div className="settings-card"><h3>Tarefas</h3><label className="settings-sound-toggle"><span><strong>Som ao concluir</strong><small>Reproduz um som breve ao completar uma tarefa.</small></span><input type="checkbox" checked={completionSoundEnabled} onChange={(event) => onCompletionSoundChange(event.target.checked)} /></label></div>}
            {showData && <div className="settings-card settings-data">
              <h3>Dados locais</h3>
              <button type="button" onClick={onExportBackup}>Exportar backup</button>
              <button type="button" onClick={onOpenBackups}>Backups…</button>
              {backupStatus && <p role="status">{backupStatus}</p>}
            </div>}
          </>
        ) : <p className="settings-no-results">Sem definições para “{query}”.</p>}
      </div>
    </section>
  );
}
