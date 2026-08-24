import { getItem, removeItem, setItem } from './storage';

/**
 * Phase 1 access gate.
 *
 * This is a build gate for TestFlight, not a security boundary. The passcodes
 * are shared with testers and live in the bundle, so treat them as a doorbell.
 * Clerk replaces this wholesale, at which point this file goes away.
 */

/**
 * Passcode to data owner.
 *
 * Each passcode opens a separate set of trips, which is what makes a scratch
 * account possible without touching real ones. It is separation, not privacy:
 * the API's bearer token is shared and ships in the bundle, so anyone holding
 * it can read either account regardless of which passcode they know. Nothing
 * private should live behind it.
 *
 * All passcodes must be the same length, because the gate submits as soon as
 * enough digits are entered.
 */
const ACCOUNTS: Record<string, string> = {
  '0707': 'drift-owner',
  '0000': 'drift-second',
};

export const PASSCODE_LENGTH = 4;

/** The owner a passcode opens, or null when it opens nothing. */
export function ownerForPasscode(entry: string): string | null {
  return ACCOUNTS[entry] ?? null;
}

const UNLOCKED_KEY = 'drift.unlocked';
const OWNER_KEY = 'drift.owner';

/**
 * Which account the app is currently in.
 *
 * Mirrored into a module variable because every API request has to attach it
 * and reading storage is async. PinGate sets it before rendering anything that
 * fetches, so a request can never go out with the wrong owner.
 */
let activeOwner = 'drift-owner';

export function currentOwner(): string {
  return activeOwner;
}

/** The stored session, or null when the app is locked. */
export async function unlockedOwner(): Promise<string | null> {
  if ((await getItem(UNLOCKED_KEY)) !== 'true') return null;
  const owner = (await getItem(OWNER_KEY)) ?? 'drift-owner';
  activeOwner = owner;
  return owner;
}

export async function markUnlocked(owner: string): Promise<void> {
  activeOwner = owner;
  await setItem(OWNER_KEY, owner);
  await setItem(UNLOCKED_KEY, 'true');
}

export async function lock(): Promise<void> {
  activeOwner = 'drift-owner';
  await removeItem(UNLOCKED_KEY);
  await removeItem(OWNER_KEY);
}
