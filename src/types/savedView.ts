export type SavedViewSection = {
  id: string;
  title: string;
  includedTagIds: string[];
  excludedTagIds: string[];
  isParentTasksOnly: boolean;
  assignedTaskIds: string[];
  taskOrder: string[];
  projectIds: string[];
  taskDoneState: 'all' | 'done' | 'open';
  scheduledState: 'all' | 'scheduled' | 'unscheduled';
  backlogState: 'all' | 'backlog' | 'normal';
};

export type SavedView = {
  id: string;
  title: string;
  layout: 'list' | 'board';
  cols: number;
  orderKey: number;
  sections: SavedViewSection[];
};
