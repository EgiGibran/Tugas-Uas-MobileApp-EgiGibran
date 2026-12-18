import { localDeadline, localParts } from './date.ts';
import type { Task } from './tasks';

// Use local noon for calendar cells so a midnight offset change cannot shift the day.
function monthLength(year: number, month: number) {
  return new Date(year, month + 1, 0, 12).getDate();
}

export function getMonthGrid(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const days = monthLength(year, month);
  const size = Math.ceil((offset + days) / 7) * 7;
  return Array.from({ length: size }, (_, index) => {
    const day = index - offset + 1;
    return day > 0 && day <= days ? new Date(year, month, day, 12) : null;
  });
}

export function shiftMonth(selected: Date, direction: -1 | 1) {
  const year = selected.getFullYear();
  const month = selected.getMonth() + direction;
  const day = Math.min(selected.getDate(), monthLength(year, month));
  return new Date(year, month, day, 12);
}

export function calendarTaskDeadline(date: string, now = new Date()) {
  const suggested = localParts(new Date(now.getTime() + 2 * 60 * 60 * 1000));
  // Keep late-evening scheduling on the tapped date. Noon is a fallback for DST gaps.
  const time = date === localParts(now).date && suggested.date !== date ? '23:59' : suggested.time;
  return localDeadline(date, time) ?? localDeadline(date, '12:00') ?? undefined;
}

// Each bucket supplies both the date's indicator and its list, including completed tasks.
export function groupTasksByDay(tasks: readonly Task[]) {
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    const key = localParts(new Date(task.deadline)).date;
    const group = groups.get(key);
    if (group) group.push(task);
    else groups.set(key, [task]);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
  }
  return groups;
}
