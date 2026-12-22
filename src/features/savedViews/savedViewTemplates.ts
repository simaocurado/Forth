import type { SavedViewSection } from '../../types/savedView';
import type { Tag } from '../../types/tag';

export type SavedViewTemplate = {
  title: string;
  cols: 2 | 3;
  sections: SavedViewSection[];
};

const templateTagNames: Record<string, string> = {
  'template:important': 'Importante',
  'template:urgent': 'Urgente',
  'template:in-progress': 'Em progresso',
};

export function templateTagName(id: string): string | null {
  return templateTagNames[id] ?? null;
}

export function newSavedViewSection(title = 'Todas as tarefas'): SavedViewSection {
  return {
    id: crypto.randomUUID(), title, includedTagIds: [], excludedTagIds: [],
    isParentTasksOnly: false, assignedTaskIds: [], taskOrder: [], projectIds: [],
    taskDoneState: 'all', scheduledState: 'all', backlogState: 'all',
  };
}

function templateTagId(tags: Tag[], names: string[], placeholder: string): string {
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
  return tags.find((tag) => names.some((name) => normalize(tag.title) === normalize(name)))?.id ?? placeholder;
}

export function kanbanTemplate(tags: Tag[]): SavedViewTemplate {
  const progress = templateTagId(tags, ['Em progresso', 'In progress', 'In-progress'], 'template:in-progress');
  return {
    title: 'Kanban', cols: 3,
    sections: [
      { ...newSavedViewSection('A Fazer'), taskDoneState: 'open', backlogState: 'normal', excludedTagIds: [progress] },
      { ...newSavedViewSection('Em progresso'), taskDoneState: 'open', backlogState: 'normal', includedTagIds: [progress] },
      { ...newSavedViewSection('Concluído'), taskDoneState: 'done', backlogState: 'normal' },
    ],
  };
}

export function matrixTemplate(tags: Tag[]): SavedViewTemplate {
  const important = templateTagId(tags, ['Importante', 'Important'], 'template:important');
  const urgent = templateTagId(tags, ['Urgente', 'Urgent'], 'template:urgent');
  return {
    title: 'Matriz de Eisenhower', cols: 2,
    sections: [
      { ...newSavedViewSection('Urgente & Importante'), isParentTasksOnly: true, includedTagIds: [urgent, important] },
      { ...newSavedViewSection('Não Urgente & Importante'), isParentTasksOnly: true, includedTagIds: [important], excludedTagIds: [urgent] },
      { ...newSavedViewSection('Urgente & Não Importante'), isParentTasksOnly: true, includedTagIds: [urgent], excludedTagIds: [important] },
      { ...newSavedViewSection('Não Urgente & Não Importante'), isParentTasksOnly: true, excludedTagIds: [urgent, important] },
    ],
  };
}
