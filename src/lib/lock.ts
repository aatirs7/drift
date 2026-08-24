import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Phase 1 access gate.
 *
 * This is a build gate for TestFlight, not a security boundary. The passcode
 * is shared with testers and lives in the bundle, so treat it as a doorbell.
 * Clerk replaces it wholesale in Phase 2, at which point this file goes away.
 */
export const PASSCODE = '0707';
export const PASSCODE_LENGTH = PASSCODE.length;

const KEY = 'drift.unlocked';

/** SecureStore has no web implementation, so fall back to localStorage there. */
async function get(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function set(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // Private browsing, nothing to do. The user unlocks again next launch.
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function isUnlocked(): Promise<boolean> {
  return (await get(KEY)) === 'true';
}

export async function markUnlocked(): Promise<void> {
  await set(KEY, 'true');
}

export async function lock(): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.removeItem(KEY);
    } catch {
      // Nothing to do.
    }
    return;
  }
  await SecureStore.deleteItemAsync(KEY);
}
