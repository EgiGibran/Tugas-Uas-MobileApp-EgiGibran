import { useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useFeedback } from '@/components/Feedback';
import { useAccountQuery } from './useAccountQuery';
import { supabase } from '@/lib/supabase';
import { onTaskChange, notifyTaskChange } from '@/lib/taskChanges';
import { createTaskWriter, getTask, listTasks, taskFeedback, type TaskChange } from '@/lib/tasks';

export function useTaskRefresh(refetch: () => void, taskId?: string) {
  const owner = useAuth().session?.user.id;
  useLayoutEffect(() => {
    if (owner) return onTaskChange(owner, refetch, taskId);
  }, [owner, refetch, taskId]);
}

export function useTasks() {
  const query = useAccountQuery((owner, signal) => {
    if (!supabase) throw new Error('Supabase unavailable');
    return listTasks(supabase, owner, signal);
  });
  useTaskRefresh(query.refetch);
  return query;
}

export function useTask(id: string) {
  const account = useAuth().session?.user.id;
  const query = useAccountQuery((owner, signal) => {
    if (!supabase) throw new Error('Supabase unavailable');
    return getTask(supabase, owner, id, signal);
  }, id);
  const { refetch, acceptServerData } = query;
  useLayoutEffect(() => {
    if (account) return onTaskChange(account, saved => {
      if (saved === undefined) refetch();
      else acceptServerData(saved);
    }, id);
  }, [account, id, refetch, acceptServerData]);
  return query;
}

// Mount inside the keyed account screen. The query refresh is independent of
// mutation success so retrying a failed read never replays an insert.
export function useTaskMutation(owner: string) {
  const show = useFeedback();
  const [busy, setBusy] = useState(false);
  const success = useRef<((id: string) => void) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writer] = useState(() => {
    if (!supabase) throw new Error('Supabase unavailable');
    return createTaskWriter(supabase, owner, (failure, id, saved) => {
      setBusy(false);
      setError(failure);
      if (id) {
        // Re-read lists (including status and history), the open detail, and counts.
        notifyTaskChange(owner, id, saved);
        success.current?.(id);
      }
      success.current = null;
    });
  });
  useLayoutEffect(() => writer.cancel, [writer]);

  function submit(change: TaskChange, onSaved?: (id: string) => void) {
    if (!writer.submit(change)) return;
    success.current = id => {
      show(taskFeedback(change));
      onSaved?.(id);
    };
    setBusy(true);
    setError(null);
  }
  return { busy, error, submit, clearError: () => setError(null) };
}
