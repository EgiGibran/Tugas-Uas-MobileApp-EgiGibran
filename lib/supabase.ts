import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, processLock } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { fetchWithAuthTimeout } from './auth';
import { withUploadCancellation } from './avatar';

function initializeClient(verification = false) {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key || !/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)) return null;

  try {
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'https:' || !endpoint.hostname.includes('.') ||
        endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
        endpoint.pathname !== '/') return null;

    return createClient(endpoint.origin, key, {
      global: { fetch: withUploadCancellation(fetchWithAuthTimeout) },
      auth: verification ? {
        storageKey: 'taskflow.verify', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
      } : {
        ...(Platform.OS !== 'web' ? { storage: AsyncStorage, lock: processLock } : {}),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  } catch {
    // Configuration errors must never expose input values.
    return null;
  }
}

export const supabase = initializeClient();

// signInWithPassword replaces its client's session even before the caller can check the ID.
export function createPasswordVerifier() {
  const client = initializeClient(true);
  if (!client) throw new Error('Authentication unavailable');
  return client.auth;
}
