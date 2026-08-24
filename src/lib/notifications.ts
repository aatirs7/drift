import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { DateString, Trip, TripItem } from '@/data/types';
import { planNotifications } from './schedule';
import { getItem, setItem } from './storage';

/**
 * Local notifications, scheduled on the device.
 *
 * There is no push infrastructure and none is needed. Everything Drift has to
 * say is knowable in advance from the itinerary, so it is all scheduled
 * locally and recomputed whenever the itinerary changes. Nothing leaves the
 * phone, and it all still works in airplane mode.
 *
 * src/lib/schedule.ts decides what to send and when. This file only talks to
 * the OS.
 */

const KEY = 'drift.notifications';

/**
 * iOS keeps at most 64 pending local notifications per app and silently drops
 * the rest. The plan is sorted by time and truncated so the ones that survive
 * are the soonest, which are also the ones that matter.
 */
const IOS_PENDING_LIMIT = 64;

/** expo-notifications has no web implementation, and the QA harness is web. */
const SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

export type PermissionState = 'granted' | 'denied' | 'undetermined';

/**
 * Foreground presentation.
 *
 * A reminder that arrives while the user is looking at the trip it is about is
 * still worth showing, because it is a time based nudge rather than a reply to
 * something they just did.
 */
export function installNotificationHandler() {
  if (!SUPPORTED) return;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** The master toggle, stored locally. On by default once permission is given. */
export async function isEnabled(): Promise<boolean> {
  // Absent means never set, which is on. The toggle only ever has to record a
  // deliberate no.
  return (await getItem(KEY)) !== 'false';
}

export async function setEnabled(enabled: boolean): Promise<void> {
  await setItem(KEY, enabled ? 'true' : 'false');
}

export async function permissionState(): Promise<PermissionState> {
  if (!SUPPORTED) return 'denied';

  const { status } = await Notifications.getPermissionsAsync();
  if (status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  return 'undetermined';
}

/**
 * Asks for permission, once, at the moment it makes sense.
 *
 * Called on first trip creation rather than on first launch. Asking before
 * there is a trip is asking to interrupt someone about nothing, and it is the
 * fastest way to get a permanent no.
 */
export async function requestPermission(): Promise<boolean> {
  if (!SUPPORTED) return false;

  const current = await Notifications.getPermissionsAsync();
  if (current.status === 'granted') return true;
  // Already refused. iOS will not ask twice, so the settings row says where to
  // change it instead of pretending a second prompt is coming.
  if (!current.canAskAgain) return false;

  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

/**
 * Rebuilds the entire schedule from current data.
 *
 * Cancel everything and reschedule, rather than working out a diff. The
 * schedule is small, deriving it is cheap, and a diff would have to be right
 * about every edit, deletion and date change to avoid leaving a notification
 * behind for an item that no longer exists.
 *
 * Safe to call often: on foreground, and after any trip or item mutation.
 */
export async function syncNotifications(
  trips: Trip[],
  items: TripItem[],
  today: DateString
): Promise<void> {
  if (!SUPPORTED) return;

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return;

  // Cancel first, so switching the toggle off leaves nothing behind.
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!(await isEnabled())) return;

  const planned = planNotifications(trips, items, new Date(), today)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, IOS_PENDING_LIMIT);

  await Promise.all(
    planned.map((entry) =>
      Notifications.scheduleNotificationAsync({
        identifier: entry.id,
        content: {
          title: entry.title,
          // An empty body is dropped rather than shown as a blank line.
          body: entry.body || undefined,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: entry.at,
        },
      }).catch(() => {
        // One malformed entry must not take the rest of the schedule with it.
      })
    )
  );
}
