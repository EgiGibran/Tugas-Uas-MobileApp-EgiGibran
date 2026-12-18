import { useAccountQuery } from '@/hooks/useAccountQuery';
import { listCategories } from '@/lib/categories';
import { supabase } from '@/lib/supabase';
import { useTaskRefresh } from './useTasks';

export function useCategories() {
  const query = useAccountQuery((userId, signal) => {
    if (!supabase) throw new Error('Supabase is unavailable');
    return listCategories(supabase, userId, signal);
  });
  useTaskRefresh(query.refetch);
  return query;
}
