import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { AccountError } from './accountAction.ts';
import { authErrorMessage } from './auth.ts';

type Auth = SupabaseClient['auth'];
export type PasswordFields = { current: string; next: string; confirmation: string };
export const emptyPasswords: PasswordFields = { current: '', next: '', confirmation: '' };

export function passwordErrors(fields: PasswordFields) {
  const errors: Partial<Record<keyof PasswordFields, string>> = {};
  if (!fields.current.trim()) errors.current = 'Enter your current password.';
  if (!fields.next.trim() || fields.next.length < 6) errors.next = 'Use at least 6 characters.';
  else if (fields.current === fields.next) errors.next = 'Choose a different password.';
  if (!fields.confirmation) errors.confirmation = 'Confirm your new password.';
  else if (fields.confirmation !== fields.next) errors.confirmation = 'Passwords do not match.';
  return errors;
}

const expired = 'Your session is no longer valid. Please sign in again.';

function checkSession(session: Session | null, owner: string, signal: AbortSignal) {
  if (signal.aborted || !session?.access_token || session.user.id !== owner || !session.user.email ||
      (session.expires_at !== undefined && session.expires_at <= Date.now() / 1000)) {
    throw new AccountError(expired);
  }
  return session.user.email;
}

function passwordFailure(error: { code?: string; status?: number }, verifying: boolean) {
  if (verifying && error.code === 'invalid_credentials') return 'Current password is incorrect.';
  if (error.code === 'same_password') return 'Choose a different password.';
  if (error.status === 401 || error.status === 403 || error.code === 'session_not_found' ||
      error.code === 'reauthentication_needed') return expired;
  return authErrorMessage(error);
}

export async function changePassword(auth: Auth, createVerifier: () => Auth, owner: string,
  fields: PasswordFields, signal: AbortSignal) {
  const invalid = Object.values(passwordErrors(fields))[0];
  if (invalid) throw new AccountError(invalid);
  const current = await auth.getSession();
  if (current.error) throw new AccountError(passwordFailure(current.error, false));
  const email = checkSession(current.data.session, owner, signal);
  const verifier = createVerifier();
  try {
    const verified = await verifier.signInWithPassword({ email, password: fields.current });
    if (verified.error) throw new AccountError(passwordFailure(verified.error, true));
    if (verified.data.user?.id !== owner || checkSession(verified.data.session, owner, signal) !== email) {
      throw new AccountError(expired);
    }
    const active = await auth.getSession();
    if (active.error || checkSession(active.data.session, owner, signal) !== email) throw new AccountError(expired);
    const result = await auth.updateUser({ password: fields.next });
    if (result.error) throw new AccountError(passwordFailure(result.error, false));
    if (signal.aborted || result.data.user?.id !== owner) throw new AccountError(expired);
  } finally {
    // Drop the temporary login without signing out the main app or other devices.
    void verifier.signOut({ scope: 'local' }).catch(() => {}).finally(() => verifier.dispose());
  }
}

export async function logout(auth: Auth, owner: string) {
  const current = await auth.getSession();
  if (current.data.session?.user.id !== owner) throw new AccountError(expired);
  const result = await auth.signOut({ scope: 'local' });
  if (result.error) throw new AccountError('Server sign-out could not be confirmed. Check your connection.');
}
