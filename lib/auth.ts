import type { Session, SupabaseClient } from '@supabase/supabase-js';

export type AuthMode = 'login' | 'register' | 'forgot';
export type AuthFields = { name: string; email: string; password: string; confirmation: string };
export type FieldErrors = Partial<Record<keyof AuthFields, string>>;
export type SessionState = {
  status: 'unconfigured' | 'loading' | 'ready' | 'error';
  session: Session | null;
};

export function authDestination({ status, session }: SessionState) {
  if (status !== 'ready') return null;
  return session?.user?.id && session.access_token ? '/(tabs)/home' : '/welcome';
}

export function watchSession(auth: SupabaseClient['auth'], publish: (state: SessionState) => void) {
  let active = true;
  const timer = setTimeout(() => {
    if (active) publish({ status: 'error', session: null });
  }, 12_000);

  // INITIAL_SESSION restores persisted credentials. Keep the callback synchronous
  // and perform any profile requests outside the Supabase auth lock.
  const { data: { subscription } } = auth.onAuthStateChange((_, session) => {
    if (!active) return;
    clearTimeout(timer);
    publish({ status: 'ready', session });
  });
  return () => {
    active = false;
    clearTimeout(timer);
    subscription.unsubscribe();
  };
}

export function validateAuth(mode: AuthMode, fields: AuthFields): FieldErrors {
  const errors: FieldErrors = {};
  const email = fields.email.trim();
  if (mode === 'register' && !fields.name.trim()) errors.name = 'Enter your full name.';
  if (!email) errors.email = 'Enter your email address.';
  else if (!/^[^\s@.]+(?:\.[^\s@.]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (mode !== 'forgot') {
    if (!fields.password.trim()) errors.password = 'Enter your password.';
    else if (fields.password.length < 6) errors.password = 'Use at least 6 characters.';
  }
  if (mode === 'register') {
    if (!fields.confirmation) errors.confirmation = 'Confirm your password.';
    else if (fields.confirmation !== fields.password) errors.confirmation = 'Passwords do not match.';
  }
  return errors;
}

export function authErrorMessage(error: unknown): string {
  const { code, status, name } = (error ?? {}) as { code?: string; status?: number; name?: string };
  if (status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') {
    return 'Too many requests. Wait a moment and try again.';
  }
  if (status === 0 || name === 'AuthRetryableFetchError' || name === 'AbortError' || name === 'TypeError') {
    return 'Could not reach TaskFlow. Check your connection and try again.';
  }
  switch (code) {
    case 'invalid_credentials': return 'Incorrect email or password. Please try again.';
    case 'email_not_confirmed': return 'Confirm your email before signing in.';
    case 'email_exists':
    case 'user_already_exists': return 'This email is already registered. Try signing in.';
    case 'email_address_invalid':
    case 'email_address_not_authorized': return 'Check your email address and try again.';
    case 'weak_password': return 'Choose a stronger password with a mix of letters, numbers and symbols.';
    case 'signup_disabled': return 'Registration is currently unavailable.';
    case 'user_banned': return 'This account is currently unavailable.';
    default: return 'We couldn’t complete your request. Please try again.';
  }
}

export async function submitAuth(auth: SupabaseClient['auth'], mode: AuthMode, fields: AuthFields) {
  const email = fields.email.trim();
  if (mode === 'forgot') {
    const { error } = await auth.resetPasswordForEmail(email);
    if (error) throw error;
    return 'reset-requested';
  }
  const credentials = { email, password: fields.password };
  if (mode === 'register') {
    const { data, error } = await auth.signUp({
      ...credentials, options: { data: { name: fields.name.trim() } },
    });
    if (error) throw error;
    if (!data.session) return 'confirm-email';
  } else {
    const { data, error } = await auth.signInWithPassword(credentials);
    if (error) throw error;
    if (!data.session) throw new Error('Missing session');
  }
  // The auth observer owns navigation, including when the session arrives first.
  return 'signed-in';
}

// Only Auth requests need a separate transport deadline. Account queries already
// supply their own AbortSignal and must retain control of it.
export const fetchWithAuthTimeout: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.includes('/auth/v1/') || init?.signal) return fetch(input, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};
