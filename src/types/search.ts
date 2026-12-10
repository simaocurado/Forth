import type { Project } from './project';

export type TaskSearchResult = {
  id: string;
  title: string;
  projectId: string;
  projectTitle: string;
  parentTitle: string | null;
  isDone: boolean;
  isBacklog: boolean;
  matchedInNotes: boolean;
  matchedInTag: boolean;
};

export type TaskSearchResponse = {
  projects: Project[];
  results: TaskSearchResult[];
  deletedResults: TaskSearchResult[];
  hasHiddenCompleted: boolean;
};
