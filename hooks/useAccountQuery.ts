import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { createAccountRequest, type AccountLoader, type QueryResult } from '@/lib/accountRequest';

// Pass a stable key for any extra query inputs, e.g. the task ID on a detail route.
// A loader must throw on a Supabase error and attach the supplied signal when supported.
export function useAccountQuery<T>(load: AccountLoader<T>, key = '') {
  const { status, session } = useAuth();
  const userId = status === 'ready' ? session?.user.id ?? null : null;
  const loader = useRef(load);
  useLayoutEffect(() => { loader.current = load; }, [load]);

  const [snapshot, setSnapshot] = useState<{
    userId: string | null;
    key: string;
    result: QueryResult<T>;
  }>();
  const refresh = useRef<(() => void) | null>(null);
  const replace = useRef<((data: T) => void) | null>(null);
  const acceptServerData = useCallback((data: T) => replace.current?.(data), []);
  const refetch = useCallback(() => refresh.current?.(), []);

  useLayoutEffect(() => {
    const request = createAccountRequest<T>((owner, result) => {
      setSnapshot({ userId: owner, key, result });
    });
    refresh.current = () => request.start(userId, loader.current);
    replace.current = data => {
      if (!userId) return;
      request.cancel();
      setSnapshot({ userId, key, result: { status: 'success', data, error: null } });
    };
    refresh.current();
    return () => {
      refresh.current = null;
      replace.current = null;
      request.cancel();
    };
  }, [userId, key]);

  const returning = useRef(false);
  useFocusEffect(useCallback(() => {
    if (returning.current) refetch();
    return () => { returning.current = true; };
  }, [refetch]));

  // Mask the previous account synchronously, before the effect for this render runs.
  const result: QueryResult<T> = snapshot?.userId === userId && snapshot.key === key
    ? snapshot.result
    : { status: userId ? 'loading' : 'idle', data: null, error: null };
  return { ...result, retry: refetch, refetch, acceptServerData };
}
