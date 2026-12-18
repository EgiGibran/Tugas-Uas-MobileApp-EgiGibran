export type AccountLoader<T> = (userId: string, signal: AbortSignal) => Promise<T>;

export type QueryResult<T> =
  | { status: 'idle' | 'loading'; data: null; error: null }
  | { status: 'success'; data: T; error: null }
  | { status: 'error'; data: null; error: string };

export function createAccountRequest<T>(
  publish: (userId: string | null, result: QueryResult<T>) => void,
  timeoutMs = 12_000,
) {
  let pending: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    const obsolete = pending;
    pending = null;
    obsolete?.abort();
  }

  function start(userId: string | null, load: AccountLoader<T>) {
    cancel();
    if (!userId) {
      publish(null, { status: 'idle', data: null, error: null });
      return;
    }
    const request = new AbortController();
    pending = request;
    publish(userId, { status: 'loading', data: null, error: null });

    // Settle the UI even if the transport ignores cancellation or never resolves.
    timer = setTimeout(() => {
      if (pending !== request) return;
      cancel();
      publish(userId, { status: 'error', data: null, error: 'Request timed out. Please try again.' });
    }, timeoutMs);

    async function run(id: string) {
      let result: QueryResult<T>;
      try {
        const data = await load(id, request.signal);
        result = { status: 'success', data, error: null };
      } catch {
        result = { status: 'error', data: null, error: 'Could not load your data. Please try again.' };
      }
      if (pending !== request) return;
      clearTimeout(timer);
      pending = null;
      publish(id, result);
    }
    void run(userId);
  }

  return { start, cancel };
}
