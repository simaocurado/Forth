import type { Tag } from './tag';

export type ArchivedTask = {
  task: Task;
  archivedDay: string;
};

export type Task = {
  id: string;
  title: string;
  created: number;
  isDone: boolean;
  doneOn: number | null;
  projectId: string;
  parentId: string | null;
  isBacklog: boolean;
  dueDay: string | null;
  dueWithTime: number | null;
  notes: string;
  timeSpent: number;
  timeEstimate: number | null;
  tags: Tag[];
};
