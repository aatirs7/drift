import { Linking, Platform } from 'react-native';

import type { TripItem } from '@/data/types';

/**
 * Handing an item's location to the maps app.
 *
 * Deliberately the smallest possible feature: no map is drawn, nothing is
 * geocoded here, and there is no picker. An item either has somewhere to open
 * or it does not, and when it does the row gets one dim pin.
 */

/**
 * The location an item can be opened at, or null.
 *
 * Only `meta.address` yields one today. `placeId` is reserved for the planner
 * and is not usable yet: Apple Maps takes a query string, not an opaque id, so
 * a place id on its own has nothing to search for. When the planner starts
 * supplying names or coordinates alongside it, this function is the one place
 * that has to learn about them.
 */
export function locationOf(item: TripItem): string | null {
  const address = item.meta?.address?.trim();
  return address ? address : null;
}

/**
 * Opens the location in Apple Maps.
 *
 * The `maps:` scheme goes straight to the app. The https form is the fallback,
 * because a simulator or a device with Maps removed has nothing registered for
 * the scheme, and silently doing nothing is worse than opening a web map.
 */
export async function openInMaps(location: string): Promise<boolean> {
  const query = encodeURIComponent(location);
  const scheme = Platform.OS === 'ios' ? `maps:0,0?q=${query}` : `geo:0,0?q=${query}`;
  const web = `https://maps.apple.com/?q=${query}`;

  try {
    if (await Linking.canOpenURL(scheme)) {
      await Linking.openURL(scheme);
      return true;
    }
    await Linking.openURL(web);
    return true;
  } catch {
    return false;
  }
}
