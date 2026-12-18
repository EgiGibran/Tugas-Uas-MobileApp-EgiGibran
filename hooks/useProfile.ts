import { useLayoutEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useAccountQuery } from '@/hooks/useAccountQuery';
import { loadProfile, onProfileChange } from '@/lib/profile';
import { supabase } from '@/lib/supabase';

export function useProfile() {
  const { session } = useAuth();
  const query = useAccountQuery((userId, signal) => {
    if (!supabase || session?.user.id !== userId) throw new Error('Account unavailable');
    return loadProfile(supabase, session.user, signal);
  });
  const owner = session?.user.id;
  const { acceptServerData } = query;
  useLayoutEffect(() => {
    if (owner) return onProfileChange(owner, acceptServerData);
  }, [owner, acceptServerData]);
  return query;
}
