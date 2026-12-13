import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';
import { config } from '../config';

// SecureStore values are limited (~2 KB); Supabase sessions are larger, so store in chunks.
const CH = 1800;

const webStorage = {
  async getItem(k: string) {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
  },
  async setItem(k: string, v: string) {
    if (typeof localStorage !== 'undefined') localStorage.setItem(k, v);
  },
  async removeItem(k: string) {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(k);
  },
};

const secureStorage = {
  async getItem(k: string) {
    const nRaw = await SecureStore.getItemAsync(`${k}.n`);
    if (!nRaw) return null;
    const n = Number(nRaw);
    if (!Number.isInteger(n) || n <= 0) return null;

    let s = '';
    for (let i = 0; i < n; i++) {
      const part = await SecureStore.getItemAsync(`${k}.${i}`);
      if (part === null) return null;
      s += part;
    }
    return s;
  },
  async setItem(k: string, v: string) {
    const prevN = Number((await SecureStore.getItemAsync(`${k}.n`)) ?? 0);
    const parts = Math.ceil(v.length / CH);
    for (let i = 0; i < parts; i++) {
      await SecureStore.setItemAsync(`${k}.${i}`, v.slice(i * CH, (i + 1) * CH));
    }
    await SecureStore.setItemAsync(`${k}.n`, String(parts));
    // Clean up any leftover chunks if the new payload is shorter than the previous one.
    for (let i = parts; i < prevN; i++) {
      await SecureStore.deleteItemAsync(`${k}.${i}`);
    }
  },
  async removeItem(k: string) {
    const n = Number((await SecureStore.getItemAsync(`${k}.n`)) ?? 0);
    for (let i = 0; i < n; i++) {
      await SecureStore.deleteItemAsync(`${k}.${i}`);
    }
    await SecureStore.deleteItemAsync(`${k}.n`);
  },
};

const store = Platform.OS === 'web' ? webStorage : secureStorage;

export const supabase = createClient(config.supabaseUrl, config.supabaseKey, {
  auth: {
    storage: store,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Pause token auto-refresh while backgrounded and resume when foregrounded.
if (Platform.OS !== 'web') {
  if (AppState.currentState === 'active') {
    supabase.auth.startAutoRefresh();
  }
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
