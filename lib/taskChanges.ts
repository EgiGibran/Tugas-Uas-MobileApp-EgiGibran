// Only the affected account's mounted queries are notified. No records are cached here.
import type { Task } from './tasks';

type Listener = (owner: string, id: string, saved?: Task | null) => void;
const listeners = new Set<Listener>();

export function onTaskChange(owner: string, refresh: (saved?: Task | null) => void, taskId?: string) {
  const listener: Listener = (account, id, saved) => {
    if (account === owner && (!taskId || taskId === id)) refresh(saved);
  };
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function notifyTaskChange(owner: string, id: string, saved?: Task | null) {
  for (const listener of listeners) listener(owner, id, saved);
}
