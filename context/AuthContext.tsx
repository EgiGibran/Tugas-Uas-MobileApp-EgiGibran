import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import { watchSession, type SessionState } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

const AuthContext = createContext<(SessionState & { retry: () => void }) | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<SessionState>({
    status: supabase ? 'loading' : 'unconfigured',
    session: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    const { auth } = supabase;
    const unsubscribe = watchSession(auth, setState);

    const syncRefresh = (status: typeof AppState.currentState) => {
      if (status === 'active') void auth.startAutoRefresh();
      else void auth.stopAutoRefresh();
    };
    const native = Platform.OS !== 'web';
    const listener = native ? AppState.addEventListener('change', syncRefresh) : null;
    if (native) syncRefresh(AppState.currentState);

    return () => {
      unsubscribe();
      listener?.remove();
      if (native) void auth.stopAutoRefresh();
    };
  }, [attempt]);

  function retry() {
    setState({ status: 'loading', session: null });
    setAttempt(value => value + 1);
  }

  return <AuthContext.Provider value={{ ...state, retry }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is missing');
  return value;
}
