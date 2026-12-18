export type ThemePreference = 'light' | 'dark' | 'system';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'high' | 'medium' | 'low';

export type HistoryEntry = {
  id: string;
  timestamp: string;
  action: 'created' | 'edited' | 'status_changed';
  detail?: string;
};
