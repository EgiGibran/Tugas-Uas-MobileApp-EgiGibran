import type { SupabaseClient, User } from '@supabase/supabase-js';
import { AccountError } from './accountAction.ts';
import { uploadAvatar, type Avatar } from './avatar.ts';

export type Profile = { id: string; name: string; avatar_url: string | null };

const listeners = new Set<(profile: Profile) => void>();
export function onProfileChange(owner: string, accept: (profile: Profile) => void) {
  const listener = (profile: Profile) => { if (profile.id === owner) accept(profile); };
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function profileName(value: string) {
  const name = value.trim();
  if (!name) throw new AccountError('Enter your display name.');
  return name;
}

async function requireOwner(client: SupabaseClient, owner: string, signal: AbortSignal) {
  if (signal.aborted) throw new Error('Canceled');
  const { data, error } = await client.auth.getSession();
  if (signal.aborted || error || !data.session?.access_token || data.session.user.id !== owner) {
    throw new AccountError('Your session changed. Please sign in again.');
  }
}

// Remember a completed upload for retries of the profile update, only within this editor.
export function createProfileSaver(client: SupabaseClient, owner: string, uuid: () => string) {
  let staged: { photo: Avatar; url: string } | undefined;
  return async (current: Profile, value: string, photo: Avatar | null, signal: AbortSignal) => {
    const name = profileName(value);
    if (current.id !== owner) throw new Error('Wrong account');
    await requireOwner(client, owner, signal);
    const bucket = client.storage.from('avatars');
    if (photo && staged?.photo !== photo) {
      const url = await uploadAvatar(client, owner, photo, uuid(), signal);
      staged = { photo, url };
      await requireOwner(client, owner, signal);
    }
    const avatar = photo ? staged?.url : undefined;
    const { data, error } = await client.from('profiles').update(avatar ? { name, avatar_url: avatar } : { name })
      .eq('id', owner).select('id,name,avatar_url').abortSignal(signal).maybeSingle<Profile>();
    if (signal.aborted || error || !data || data.id !== owner || (avatar && data.avatar_url !== avatar)) {
      throw new AccountError('Couldn’t confirm the profile update. Please try again.');
    }
    staged = undefined;
    for (const listener of listeners) listener(data);
    // Only retire photos created by this editor, after the new URL is confirmed.
    const prefix = bucket.getPublicUrl(owner + '/').data.publicUrl;
    const previous = current.avatar_url;
    if (avatar && previous && previous !== avatar && previous.startsWith(prefix)) {
      const file = previous.slice(prefix.length);
      if (/^avatar-[0-9a-f-]{36}\.(jpg|png|webp|heic|heif)$/i.test(file)) {
        void bucket.remove([owner + '/' + file]).catch(() => {});
      }
    }
    return data;
  };
}

export async function loadProfile(client: SupabaseClient, user: User, signal: AbortSignal): Promise<Profile> {
  const read = () => client.from('profiles')
    .select('id,name,avatar_url').eq('id', user.id).abortSignal(signal).maybeSingle<Profile>();

  const current = await read();
  if (current.error) throw current.error;
  if (current.data) return current.data;

  // The signup trigger normally creates this row. Handle a missing profile
  // without updating any row that a concurrent request may have created.
  const metadataName = user.user_metadata?.name;
  const name = (typeof metadataName === 'string' && metadataName.trim())
    || user.email?.split('@')[0].trim() || 'User';
  if (signal.aborted) throw new Error('Request canceled');
  const { error } = await client.from('profiles')
    .upsert({ id: user.id, name }, { onConflict: 'id', ignoreDuplicates: true })
    .abortSignal(signal);
  if (error) throw error;

  const created = await read();
  if (created.error) throw created.error;
  if (!created.data) throw new Error('Profile unavailable');
  return created.data;
}
