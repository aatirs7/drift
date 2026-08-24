import { getItem, removeItem, setItem } from './storage';

/**
 * Whether the intro carousel and sign in screen have been through once.
 *
 * Kept separate from the passcode flag in lock.ts on purpose. The passcode is
 * temporary and goes away with Clerk, but onboarding outlives it, so tying the
 * two together would mean untangling them later.
 */
const KEY = 'drift.onboarded';

export async function hasOnboarded(): Promise<boolean> {
  return (await getItem(KEY)) === 'true';
}

export async function markOnboarded(): Promise<void> {
  await setItem(KEY, 'true');
}

/** Only used to replay onboarding while working on it. */
export async function resetOnboarding(): Promise<void> {
  await removeItem(KEY);
}
