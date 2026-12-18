import { useCallback, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { calculateHome } from '@/lib/home';
import type { Task } from '@/lib/tasks';

export function useHomeSummary(tasks: Task[] | null) {
  const [now, setNow] = useState(() => new Date());
  const summary = useMemo(() => tasks && calculateHome(tasks, now), [tasks, now]);
  const refreshAt = summary?.refreshAt;

  useFocusEffect(useCallback(() => {
    const update = () => setNow(new Date());
    update();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') update();
    });
    return () => listener.remove();
  }, [tasks]));

  useFocusEffect(useCallback(() => {
    if (!refreshAt) return;
    // Wake at the next boundary. Also catch changes to the device clock or time zone.
    const delay = Math.max(1, Math.min(refreshAt - Date.now(), 60_000));
    const timer = setTimeout(() => setNow(new Date()), delay);
    return () => clearTimeout(timer);
  }, [refreshAt, now]));

  return summary;
}
