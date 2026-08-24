import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useTrips } from '@/data/store';
import { syncNotifications } from '@/lib/notifications';

/**
 * Keeps the scheduled notifications in step with the itinerary.
 *
 * Renders nothing. It exists because the schedule has two independent reasons
 * to be stale, and both have to be watched:
 *
 * - The data changed. Adding, editing or deleting a trip or an item changes
 *   what should fire, so the schedule is rebuilt whenever they change.
 * - The day changed. Nothing in the app changes when midnight passes or when
 *   the phone crosses a timezone, but the schedule is wrong afterwards.
 *   Foregrounding is the moment to notice.
 *
 * Mounted once, inside TripsProvider.
 */
export function NotificationSync() {
  const { trips, items, today } = useTrips();

  // Read inside the AppState listener, which is registered once and would
  // otherwise close over the first render's data forever.
  const current = useRef({ trips, items, today });
  useEffect(() => {
    current.current = { trips, items, today };
  }, [trips, items, today]);

  useEffect(() => {
    void syncNotifications(trips, items, today);
  }, [trips, items, today]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = current.current;
      void syncNotifications(now.trips, now.items, now.today);
    });

    return () => subscription.remove();
  }, []);

  return null;
}
