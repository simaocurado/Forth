export type BackupSummary = {
  name: string;
  createdAt: number;
  tasks: number;
  projects: number;
  tags: number;
};

export type BackupFile = {
  name: string;
  createdAt: number;
  size: number;
};

export type ImportSummary = {
  tasks: number;
  projects: number;
  tags: number;
  safetyCopy: string | null;
  skipped: string[];
};
