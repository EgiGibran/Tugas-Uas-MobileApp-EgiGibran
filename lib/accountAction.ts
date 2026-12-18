// Used inside owner-keyed screens. Never let a late completion unlock a newer action.
export class AccountError extends Error {}

export function createAccountAction(setBusy: (busy: boolean) => void, setError: (message: string | null) => void) {
  let active: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    clearTimeout(timer);
    const stale = active;
    active = null;
    stale?.abort();
  }
  function run<T>(work: (signal: AbortSignal) => Promise<T>, success: (result: T) => void,
    fallback: string, timeout = 30_000) {
    if (active) return false;
    const request = new AbortController();
    active = request;
    setBusy(true);
    setError(null);
    if (timeout) timer = setTimeout(() => {
      if (request !== active) return;
      cancel();
      setBusy(false);
      setError('Request timed out. Check your connection and try again.');
    }, timeout);
    void work(request.signal).then(value => {
      if (active !== request) return;
      clearTimeout(timer);
      active = null;
      setBusy(false);
      success(value);
    }, error => {
      if (active !== request) return;
      clearTimeout(timer);
      active = null;
      setBusy(false);
      setError(error instanceof AccountError ? error.message : fallback);
    });
    return true;
  }
  return { run, cancel };
}
