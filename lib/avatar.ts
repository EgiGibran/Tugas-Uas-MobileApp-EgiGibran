import { toByteArray } from 'base64-js';
import type * as ImagePicker from 'expo-image-picker';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AccountError } from './accountAction.ts';

type Picker = Pick<typeof ImagePicker, 'requestMediaLibraryPermissionsAsync' | 'launchImageLibraryAsync'>;
export type Avatar = { uri: string; bytes: ArrayBuffer; type: string; extension: string };

// Storage.upload has no signal option. Its fetch receives the same ArrayBuffer as the caller.
const uploads = new WeakMap<ArrayBuffer, AbortSignal>();
export function withUploadCancellation(transport: typeof fetch): typeof fetch {
  return (input, init) => {
    const signal = init?.body instanceof ArrayBuffer ? uploads.get(init.body) : undefined;
    return transport(input, signal ? { ...init, signal } : init);
  };
}

export async function uploadAvatar(client: SupabaseClient, owner: string, photo: Avatar, id: string, signal: AbortSignal) {
  const format = imageFormat(new Uint8Array(photo.bytes));
  if (!format || signal.aborted) throw new AccountError('Choose a valid photo.');
  const bucket = client.storage.from('avatars');
  const path = `${owner}/avatar-${id}.${format.extension}`;
  uploads.set(photo.bytes, signal);
  try {
    const { data, error } = await bucket.upload(path, photo.bytes, { contentType: format.type, upsert: false });
    if (signal.aborted || error || data?.path !== path) {
      throw new AccountError('Couldn’t upload your photo. Check your connection or choose another image.');
    }
    return bucket.getPublicUrl(path).data.publicUrl;
  } finally {
    if (uploads.get(photo.bytes) === signal) uploads.delete(photo.bytes);
  }
}

// The picker may transcode (especially HEIC on iOS), so the original name and MIME are unreliable.
export function imageFormat(bytes: Uint8Array) {
  const at = (offset: number, text: string) =>
    Array.from(text).every((char, i) => bytes[offset + i] === char.charCodeAt(0));
  if (bytes.length < 24) return null;
  if (at(0, '\xff\xd8\xff') && at(bytes.length - 2, '\xff\xd9')) {
    return { type: 'image/jpeg', extension: 'jpg' };
  }
  if (at(0, '\x89PNG\r\n\x1a\n') && at(12, 'IHDR') && at(bytes.length - 8, 'IEND')) {
    return { type: 'image/png', extension: 'png' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (at(0, 'RIFF') && at(8, 'WEBP') && view.getUint32(4, true) + 8 === bytes.length &&
      ['VP8 ', 'VP8L', 'VP8X'].some(tag => at(12, tag))) {
    return { type: 'image/webp', extension: 'webp' };
  }
  const end = view.getUint32(0);
  if (at(4, 'ftyp') && end >= 16 && end <= bytes.length) {
    const brands = [];
    for (let i = 8; i + 4 <= end; i += 4) {
      if (i !== 12) brands.push(String.fromCharCode(...bytes.subarray(i, i + 4)));
    }
    if (brands.some(brand => ['avif', 'avis'].includes(brand))) return null;
    if (brands.some(brand => ['heic', 'heix', 'hevc', 'hevx'].includes(brand))) {
      return { type: 'image/heic', extension: 'heic' };
    }
    if (['mif1', 'msf1'].includes(brands[0])) return { type: 'image/heif', extension: 'heif' };
  }
  return null;
}

export async function chooseAvatar(picker: Picker, signal: AbortSignal, web = false): Promise<Avatar | null> {
  // Open the browser's file chooser directly in the button's user gesture.
  if (!web) {
    const permission = await picker.requestMediaLibraryPermissionsAsync();
    if (signal.aborted) return null;
    if (!permission.granted && permission.accessPrivileges !== 'limited') {
      throw new AccountError('Photo access is off. Allow photo library access in device settings and try again.');
    }
  }
  if (signal.aborted) return null;
  const result = await picker.launchImageLibraryAsync({
    mediaTypes: ['images'], base64: true,
    ...(!web && { allowsEditing: true, aspect: [1, 1] as [number, number], quality: 0.82 }),
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  // Expo Web creates a temporary blob URI. Preview the validated bytes instead,
  // so even a rejected or canceled selection releases the browser resource.
  if (web && asset?.uri.startsWith('blob:')) URL.revokeObjectURL(asset.uri);
  if (signal.aborted) return null;
  if (!asset?.base64 || !asset.uri || !asset.width || !asset.height) {
    throw new AccountError('Couldn’t read this photo. Choose another image.');
  }
  const bytes = toByteArray(asset.base64);
  const format = imageFormat(bytes);
  if (!format) throw new AccountError('Choose a valid JPEG, PNG, WebP, HEIC or HEIF photo.');
  const buffer = bytes.buffer as ArrayBuffer;
  const uri = web ? `data:${format.type};base64,${asset.base64}` : asset.uri;
  return { uri, bytes: buffer, ...format };
}
