import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Small key value store, used for the handful of flags that have to survive a
 * relaunch: the passcode gate and whether onboarding has been seen.
 *
 * SecureStore has no web implementation, so web falls back to localStorage.
 * That fallback is for the QA harness in README.md. Nothing stored here is
 * sensitive, so the weaker guarantee on web costs nothing.
 */

export async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

export async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // Private browsing, nothing to do. The flag is set again next launch.
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function removeItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // Nothing to do.
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
