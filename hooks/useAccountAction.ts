import { useLayoutEffect, useState } from 'react';
import { createAccountAction } from '@/lib/accountAction';

export function useAccountAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [action] = useState(() => createAccountAction(setBusy, setError));
  useLayoutEffect(() => action.cancel, [action]);
  return { busy, error, run: action.run, clearError: () => setError(null) };
}
