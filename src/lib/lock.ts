import { getItem, removeItem, setItem } from './storage';

/**
 * Phase 1 access gate.
 *
 * This is a build gate for TestFlight, not a security boundary. The passcode
 * is shared with testers and lives in the bundle, so treat it as a doorbell.
 * Clerk replaces it wholesale, at which point this file goes away.
 */
export const PASSCODE = '0707';
export const PASSCODE_LENGTH = PASSCODE.length;

const KEY = 'drift.unlocked';

export async function isUnlocked(): Promise<boolean> {
  return (await getItem(KEY)) === 'true';
}

export async function markUnlocked(): Promise<void> {
  await setItem(KEY, 'true');
}

export async function lock(): Promise<void> {
  await removeItem(KEY);
}
