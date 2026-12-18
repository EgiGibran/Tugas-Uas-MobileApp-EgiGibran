import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { logout } from '@/lib/settings';
import { supabase } from '@/lib/supabase';
import { ConfirmDialog } from './ConfirmDialog';

export function LogoutDialog({ owner, close }: { owner: string; close: () => void }) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function confirm() {
    if (pending.current || !supabase) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      // The auth observer removes the entire protected stack on SIGNED_OUT.
      await logout(supabase.auth, owner);
    } catch {
      pending.current = false;
      setBusy(false);
      const message = 'Couldn’t confirm logout with the server. Check your connection.';
      setError(message);
      // Local sign-out can already have unmounted this dialog before the network response.
      const active = await supabase.auth.getSession().catch(() => null);
      if (!active?.data.session) Alert.alert('Logout not confirmed', message);
    }
  }
  return <ConfirmDialog title="Log out of TaskFlow?" confirmLabel="Logout" busy={busy} error={error}
    message="This ends your session on this device. You can sign in again to access your tasks."
    onCancel={close} onConfirm={confirm} />;
}
