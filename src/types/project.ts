export type Project = {
  id: string;
  title: string;
  isEnableBacklog: boolean;
  isHiddenFromMenu: boolean;
  folderId: string | null;
  icon: string | null;
  color: string | null;
};

export type ProjectFolder = {
  id: string;
  title: string;
  orderKey: number;
  parentId: string | null;
  color: string | null;
};

export const INBOX_PROJECT_ID = 'INBOX_PROJECT';
