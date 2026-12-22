export type SidebarSection = 'views' | 'projects' | 'planner' | 'schedule' | 'notes' | 'pomodoro';
export type SidebarVisibility = Record<SidebarSection, boolean>;

export const SIDEBAR_SECTIONS: { id: SidebarSection; label: string; icon: string; description: string }[] = [
  { id: 'views', label: 'Vistas', icon: 'view_kanban', description: 'Quadros e listas personalizadas.' },
  { id: 'projects', label: 'Projetos', icon: 'folder', description: 'Projetos, pastas e Caixa de entrada.' },
  { id: 'planner', label: 'Planeador', icon: 'edit_calendar', description: 'Planeia os próximos cinco dias.' },
  { id: 'schedule', label: 'Horário', icon: 'schedule', description: 'Blocos pessoais e tarefas agendadas.' },
  { id: 'notes', label: 'Notas', icon: 'lightbulb', description: 'Notas e ficheiros locais.' },
  { id: 'pomodoro', label: 'Pomodoro', icon: 'timelapse', description: 'Temporizador de foco e pausas.' },
];

export const DEFAULT_SIDEBAR_VISIBILITY: SidebarVisibility = {
  views: true,
  projects: true,
  planner: true,
  schedule: true,
  notes: true,
  pomodoro: true,
};

export function readSidebarVisibility(raw: string | null): SidebarVisibility {
  const next = { ...DEFAULT_SIDEBAR_VISIBILITY };
  if (!raw) return next;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return next;
    const record = parsed as Record<string, unknown>;
    for (const section of SIDEBAR_SECTIONS) {
      if (record[section.id] === false) next[section.id] = false;
    }
    return next;
  } catch {
    return next;
  }
}
