import { isOverdue, sameLocalDay } from './date.ts';
import type { Task } from './tasks';

const fourHours = 4 * 60 * 60 * 1000;

// Only call with a successful, complete account query. An unavailable list has no statistics.
export function calculateHome(tasks: readonly Task[], now: Date) {
  const time = now.getTime();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  let refreshAt = midnight.getTime();
  let completed = 0;
  let dueSoon = 0;
  let overdue = 0;
  let next: Task | null = null;
  let nextTime = Infinity;
  const today: Task[] = [];

  for (const task of tasks) {
    const due = new Date(task.deadline);
    const deadline = due.getTime();
    if (sameLocalDay(due, now)) today.push(task);
    if (task.status === 'done') {
      completed++;
      continue;
    }
    if (deadline <= time + fourHours) dueSoon++;
    else refreshAt = Math.min(refreshAt, deadline - fourHours);
    if (isOverdue(task.status, deadline, time)) overdue++;
    else if (deadline < nextTime) {
      next = task;
      nextTime = deadline;
    }
  }

  today.sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
  const total = tasks.length;
  return {
    total, unfinished: total - completed, completed, dueSoon, overdue, next, today,
    progress: total ? completed / total * 100 : 0,
    // At the deadline itself the task is still due, not yet overdue.
    refreshAt: Math.min(refreshAt, nextTime + 1),
  };
}

export type HomeSummary = ReturnType<typeof calculateHome>;

export function searchToday(today: Task[], search: string) {
  const query = search.trim().toLowerCase();
  return query ? today.filter(task => task.title.toLowerCase().includes(query)) : today;
}
