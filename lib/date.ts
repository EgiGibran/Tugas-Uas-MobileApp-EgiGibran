import type { TaskStatus } from '../types';

const pad = (n: number) => String(n).padStart(2, '0');

export function localParts(value: Date) {
  return {
    date: [String(value.getFullYear()).padStart(4, '0'), pad(value.getMonth() + 1), pad(value.getDate())].join('-'),
    time: [pad(value.getHours()), pad(value.getMinutes())].join(':'),
  };
}

// Round-trip the wall clock fields to reject overflow and nonexistent local times.
export function localDeadline(date: string, time: string): Date | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time)) return null;
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (!year || hour > 23 || minute > 59) return null;
  const result = new Date(0);
  result.setFullYear(year, month - 1, day);
  result.setHours(hour, minute, 0, 0);
  const parts = localParts(result);
  return parts.date === date && parts.time === time ? result : null;
}

export function formatTime(value: Date) {
  return value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function sameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function isOverdue(status: TaskStatus, due: number, now = Date.now()) {
  return status !== 'done' && due < now;
}

export function formatTimestamp(iso: string, short = false) {
  const value = new Date(iso);
  const today = new Date();
  const day = short && sameLocalDay(value, today) ? 'Today'
    : value.toLocaleDateString(undefined, { month: 'short', day: 'numeric',
        year: short && value.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
  return day + ', ' + formatTime(value);
}
