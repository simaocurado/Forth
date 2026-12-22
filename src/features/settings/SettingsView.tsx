import { useEffect, useRef, useState, type RefObject } from 'react';
import Icon from '../../components/Icon';
import { Dialog, DialogHeader } from '../../components/Dialog';
import { APP_AUTHOR, APP_NAME, APP_VERSION, APP_WEBSITE } from '../../lib/appInfo';
import { ACCENT_PRESETS, accentPreset, type AccentId } from './accent';
import { SIDEBAR_SECTIONS, type SidebarSection, type SidebarVisibility } from './sidebarVisibility';

export type ThemePreference = 'system' | 'dark' | 'light';

type Props = {
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  accent: AccentId;
  onAccentChange: (accent: AccentId) => void;
  completionSoundEnabled: boolean;
  onCompletionSoundChange: (enabled: boolean) => void;
  sidebarVisibility: SidebarVisibility;
  onSidebarVisibilityChange: (section: SidebarSection, visible: boolean) => void;
  onResetSidebarVisibility: () => void;
  onExportBackup: () => void;
  onOpenBackups: () => void;
  onOpenTagsManager: () => void;
  onOpenArchivedProjects: () => void;
  onToggleTags: () => void;
  tagsButtonRef: RefObject<HTMLButtonElement | null>;
  tagsMenuOpen: boolean;
  tagCount: number;
  backupStatus: string | null;
};

type SettingsTab = 'general' | 'appearance' | 'tags' | 'data';

const TABS: { id: SettingsTab; label: string; icon: string; description: string }[] = [
  { id: 'general', label: 'Geral', icon: 'settings', description: 'Preferências gerais de tarefas e projetos.' },
  { id: 'appearance', label: 'Aspeto', icon: 'palette', description: 'Tema e cor de destaque da aplicação.' },
  { id: 'tags', label: 'Etiquetas', icon: 'label', description: 'Gere e consulta as etiquetas das tarefas.' },
  { id: 'data', label: 'Dados', icon: 'database', description: 'Backups e dados guardados localmente.' },
];

const themeOptions: { value: ThemePreference; icon: string; label: string; description: string }[] = [
  { value: 'system', icon: 'brightness_auto', label: 'Sistema', description: 'Segue o tema do sistema' },
  { value: 'dark', icon: 'dark_mode', label: 'Escuro', description: 'Fundo escuro' },
  { value: 'light', icon: 'light_mode', label: 'Luz', description: 'Fundo claro' },
];

const CHANGELOG = [
  'Modais redesenhados com cabeçalho, foco inicial, armadilha de Tab e fecho por Escape.',
  'Configurações renovadas com tema, cor de destaque, som e cartões de dados mais claros.',
  'Animações discretas em diálogos, menus e feedback, com suporte a movimento reduzido.',
  'Backups simplificados: exportar e restaurar apenas no formato Forth.',
  'Novo rodapé com versão, change log, verificação de atualizações e logs.',
];

export default function SettingsView({ theme, onThemeChange, accent, onAccentChange, completionSoundEnabled, onCompletionSoundChange, sidebarVisibility, onSidebarVisibilityChange, onResetSidebarVisibility, onExportBackup, onOpenBackups, onOpenTagsManager, onOpenArchivedProjects, onToggleTags, tagsButtonRef, tagsMenuOpen, tagCount, backupStatus }: Props) {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [infoDialog, setInfoDialog] = useState<'changelog' | 'logs' | null>(null);
  const [updateState, setUpdateState] = useState<'idle' | 'checking' | 'done'>('idle');
  const updateTimer = useRef<number | null>(null);
  const search = query.trim().toLocaleLowerCase('pt-PT');
  const matches = (terms: string) => !search || terms.includes(search);
  const matchesAppearance = matches('aspeto modo escuro sistema luz tema cor app acento cor da aplicação barra lateral navegação navegacao secções secoes vistas projetos planeador horário horario notas pomodoro ativar mostrar esconder');
  const matchesData = matches('dados locais exportar backup backups');
  const matchesTags = matches('etiquetas tags criar gerir organizar tarefas');
  const matchesTaskFeedback = matches('tarefas conclusão som plim');
  const matchesProjects = matches('projetos arquivados arquivo reabrir');
  const showAppearance = search ? matchesAppearance : activeTab === 'appearance';
  const showData = search ? matchesData : activeTab === 'data';
  const showTags = search ? matchesTags : activeTab === 'tags';
  const showTaskFeedback = search ? matchesTaskFeedback : activeTab === 'general';
  const showProjects = search ? matchesProjects : activeTab === 'general';
  const hasResults = showAppearance || showData || showTags || showTaskFeedback || showProjects;
  const activeMeta = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];
  const headingIcon = search ? 'search' : activeMeta.icon;
  const headingTitle = search ? `Resultados para “${query.trim()}”` : activeMeta.label;
  const headingDescription = search ? 'A mostrar definições correspondentes em todas as secções.' : activeMeta.description;
  const allSidebarSectionsVisible = SIDEBAR_SECTIONS.every((section) => sidebarVisibility[section.id]);

  useEffect(() => () => {
    if (updateTimer.current !== null) window.clearTimeout(updateTimer.current);
  }, []);

  function checkUpdates() {
    if (updateState === 'checking') return;
    setUpdateState('checking');
    if (updateTimer.current !== null) window.clearTimeout(updateTimer.current);
    updateTimer.current = window.setTimeout(() => {
      setUpdateState('done');
      updateTimer.current = null;
    }, 550);
  }

  return (
    <section className="settings-view" aria-label="Configurações globais">
      <div className="settings-search">
        <Icon name="search" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar definições" aria-label="Pesquisar definições" />
        {query && <button type="button" className="settings-search-clear" onClick={() => setQuery('')} aria-label="Limpar pesquisa" title="Limpar pesquisa"><Icon name="close" /></button>}
      </div>
      <div className="settings-tabs" role="tablist" aria-label="Secções de configurações">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={activeTab === tab.id ? 'settings-tab active' : 'settings-tab'}
            onClick={() => { setActiveTab(tab.id); if (query) setQuery(''); }}
          >
            <Icon name={tab.icon} /><span>{tab.label}</span>
          </button>
        ))}
      </div>
      <div className="settings-content" role="tabpanel" aria-label={headingTitle}>
        {hasResults ? (
          <>
            <div className="settings-section-heading">
              <span className="settings-section-icon"><Icon name={headingIcon} /></span>
              <div>
                <h2>{headingTitle}</h2>
                <p>{headingDescription}</p>
              </div>
            </div>
            {showAppearance && (
              <>
              <section className="settings-card">
                <div className="settings-card-head">
                  <span className="settings-card-icon"><Icon name="palette" /></span>
                  <div><h3>Aspeto</h3><p>Escolhe o tema e a cor de destaque da aplicação.</p></div>
                </div>
                <div className="settings-row">
                  <span className="settings-row-label"><strong>Modo de cor</strong><small>Escuro, luz ou o que o sistema usar.</small></span>
                  <div className="theme-choice" role="group" aria-label="Modo de cor">
                    {themeOptions.map((option) => (
                      <button key={option.value} type="button" className={theme === option.value ? 'active' : ''} onClick={() => onThemeChange(option.value)} aria-pressed={theme === option.value} title={option.description}>
                        <Icon name={option.icon} /><span>{option.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="settings-row">
                  <span className="settings-row-label"><strong>Cor da app</strong><small>Usada em botões, foco e realces.</small></span>
                  <div className="accent-choice-wrap">
                    <div className="accent-choice" role="group" aria-label="Cor da aplicação">
                      {ACCENT_PRESETS.map((preset) => {
                        const selected = accent === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            className={selected ? 'accent-swatch active' : 'accent-swatch'}
                            style={{ backgroundColor: preset.dark }}
                            onClick={() => onAccentChange(preset.id)}
                            aria-label={`${preset.label}${selected ? ' (selecionada)' : ''}`}
                            aria-pressed={selected}
                            title={preset.label}
                          >
                            {selected && <Icon name="check" />}
                          </button>
                        );
                      })}
                    </div>
                    <span className="accent-name">{accentPreset(accent).label}</span>
                  </div>
                </div>
              </section>
              <section className="settings-card settings-navigation-card">
                <div className="settings-card-head">
                  <span className="settings-card-icon"><Icon name="view_sidebar" /></span>
                  <div><h3>Barra lateral</h3><p>Escolhe que secções aparecem na navegação. Hoje e Configurações ficam sempre visíveis.</p></div>
                  <button type="button" className="settings-card-action" disabled={allSidebarSectionsVisible} onClick={onResetSidebarVisibility}>
                    <Icon name="restart_alt" />Mostrar todas
                  </button>
                </div>
                <div className="settings-nav-grid" role="group" aria-label="Secções visíveis na barra lateral">
                  {SIDEBAR_SECTIONS.map((section) => {
                    const visible = sidebarVisibility[section.id];
                    return (
                      <label key={section.id} className="settings-nav-option">
                        <span className="settings-nav-option-icon"><Icon name={section.icon} /></span>
                        <span className="settings-nav-option-text">
                          <strong>{section.label}</strong>
                          <small>{section.description}</small>
                        </span>
                        <input
                          type="checkbox"
                          role="switch"
                          checked={visible}
                          onChange={(event) => onSidebarVisibilityChange(section.id, event.target.checked)}
                          aria-label={`${visible ? 'Ocultar' : 'Mostrar'} ${section.label} na barra lateral`}
                        />
                      </label>
                    );
                  })}
                </div>
              </section>
              </>
            )}
            {showTags && (
              <section className="settings-card settings-tags">
                <div className="settings-card-head">
                  <span className="settings-card-icon"><Icon name="label" /></span>
                  <div><h3>Etiquetas</h3><p>Encontra as etiquetas, abre as tarefas associadas e gere os nomes.</p></div>
                </div>
                <div className="settings-tags-actions">
                  <button type="button" ref={tagsButtonRef} onClick={onToggleTags} aria-haspopup="dialog" aria-expanded={tagsMenuOpen} aria-controls="settings-tags-menu"><Icon name="label" />Ver etiquetas <span>{tagCount}</span></button>
                  <button type="button" onClick={onOpenTagsManager}><Icon name="tune" />Gerir etiquetas…</button>
                </div>
              </section>
            )}
            {showTaskFeedback && (
              <section className="settings-card">
                <div className="settings-card-head">
                  <span className="settings-card-icon"><Icon name="notifications_active" /></span>
                  <div><h3>Tarefas</h3><p>Feedback quando concluis uma tarefa.</p></div>
                </div>
                <label className="settings-sound-toggle">
                  <span><strong>Som ao concluir</strong><small>Reproduz um som breve ao completar uma tarefa.</small></span>
                  <input type="checkbox" role="switch" checked={completionSoundEnabled} onChange={(event) => onCompletionSoundChange(event.target.checked)} />
                </label>
              </section>
            )}
            {showData && (
              <section className="settings-card settings-data">
                <div className="settings-card-head">
                  <span className="settings-card-icon"><Icon name="database" /></span>
                  <div><h3>Dados locais</h3><p>Guarda uma cópia ou restaura dados de um backup.</p></div>
                </div>
                <div className="settings-data-actions">
                  <button type="button" onClick={onExportBackup}>
                    <Icon name="download" />
                    <span><strong>Exportar backup</strong><small>Cria um ficheiro JSON com os dados atuais.</small></span>
                  </button>
                  <button type="button" onClick={onOpenBackups}>
                    <Icon name="backup" />
                    <span><strong>Backups…</strong><small>Restaurar um backup guardado do Forth.</small></span>
                  </button>
                </div>
                {backupStatus && <p className="settings-data-status" role="status"><Icon name="check_circle" />{backupStatus}</p>}
              </section>
            )}
            {showProjects && (
              <section className="settings-card settings-projects">
                <div className="settings-card-head">
                  <span className="settings-card-icon"><Icon name="inventory_2" /></span>
                  <div><h3>Projetos</h3><p>Projetos arquivados ficam guardados fora da lista principal e podem ser reabertos.</p></div>
                </div>
                <div className="settings-data-actions">
                  <button type="button" onClick={onOpenArchivedProjects}>
                    <Icon name="inventory_2" />
                    <span><strong>Ver projetos arquivados</strong><small>Reabre projetos arquivados quando precisares.</small></span>
                  </button>
                </div>
              </section>
            )}
          </>
        ) : (
          <div className="settings-no-results">
            <span><Icon name="search_off" /></span>
            <h2>Sem resultados</h2>
            <p>Sem definições para “{query}”.</p>
          </div>
        )}
      </div>
      <footer className="settings-footer">
        <div className="settings-footer-line">
          <span className="settings-footer-version">{APP_NAME} <strong>v{APP_VERSION}</strong></span>
          <span className="settings-footer-sep" aria-hidden="true">·</span>
          <button type="button" onClick={() => setInfoDialog('changelog')}>Change log</button>
          <span className="settings-footer-sep" aria-hidden="true">·</span>
          <button type="button" className={updateState === 'checking' ? 'settings-footer-action is-checking' : 'settings-footer-action'} onClick={checkUpdates} disabled={updateState === 'checking'}>
            <Icon name={updateState === 'done' ? 'check_circle' : 'sync'} />
            {updateState === 'checking' ? 'A verificar…' : 'Verificar atualizações'}
          </button>
          <span className="settings-footer-sep" aria-hidden="true">·</span>
          <button type="button" onClick={() => setInfoDialog('logs')}>Logs</button>
          <span className="settings-footer-sep" aria-hidden="true">·</span>
          <a className="settings-footer-link" href={APP_WEBSITE} target="_blank" rel="noreferrer" title="Abrir o site da app">
            <Icon name="open_in_new" />Sugestões
          </a>
          <span className="settings-footer-sep" aria-hidden="true">·</span>
          <span className="settings-footer-credit">Feito por {APP_AUTHOR}</span>
        </div>
        {updateState === 'done' && (
          <p className="settings-footer-status" role="status">
            <Icon name="check_circle" />Sem atualizações disponíveis. Estás na versão v{APP_VERSION}.
          </p>
        )}
      </footer>

      {infoDialog === 'changelog' && (
        <Dialog
          onClose={() => setInfoDialog(null)}
          className="confirm-dialog changelog-dialog dialog-form"
          labelledBy="changelog-heading"
          describedBy="changelog-description"
          initialFocusSelector=".dialog-actions .primary"
        >
          <DialogHeader
            icon="history"
            title="Change log"
            titleId="changelog-heading"
            description="Novidades desta versão do Forth."
            descriptionId="changelog-description"
            onClose={() => setInfoDialog(null)}
          />
          <div className="changelog-list">
            <section>
              <span className="changelog-version">v{APP_VERSION}</span>
              <h3>Interface e experiência</h3>
              <ul>
                {CHANGELOG.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </section>
          </div>
          <div className="dialog-actions">
            <button type="button" className="primary" onClick={() => setInfoDialog(null)}><Icon name="check" />Fechar</button>
          </div>
        </Dialog>
      )}

      {infoDialog === 'logs' && (
        <Dialog
          onClose={() => setInfoDialog(null)}
          className="confirm-dialog logs-dialog dialog-form"
          labelledBy="logs-heading"
          describedBy="logs-description"
          initialFocusSelector=".dialog-actions .primary"
        >
          <DialogHeader
            icon="terminal"
            title="Logs"
            titleId="logs-heading"
            description="Registos de atividade desta sessão."
            descriptionId="logs-description"
            onClose={() => setInfoDialog(null)}
          />
          <p className="dialog-empty"><Icon name="article" />Ainda não há registos de atividade nesta sessão.</p>
          <div className="dialog-actions">
            <button type="button" className="primary" onClick={() => setInfoDialog(null)}><Icon name="check" />Fechar</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
