import { useCallback, useEffect, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';

import { type ApiTrip, fetchTrips, isApiConfigured } from '@/lib/api';
import { todayString } from '@/lib/dates';
import { DEFAULT_HERO, HERO_FALLBACKS, TRIPS, TRIP_DOCUMENTS, TRIP_ITEMS } from './seed';
import type { DateString, Trip, TripDocument, TripItem } from './types';

export type DataSource = 'api' | 'bundled';

export type TripsState = {
  trips: Trip[];
  items: TripItem[];
  documents: TripDocument[];
  today: DateString;
  source: DataSource;
  loading: boolean;
  /** Set when the API was configured but could not be reached. */
  error: string | null;
  refresh: () => void;
};

/** Falls back to a bundled photo when a trip has no fetched hero. */
function heroFor(trip: ApiTrip): ImageSourcePropType {
  if (trip.heroImageUrl) return { uri: trip.heroImageUrl };
  return HERO_FALLBACKS[trip.id] ?? DEFAULT_HERO;
}

function toTrip(trip: ApiTrip): Trip {
  return {
    id: trip.id,
    city: trip.city,
    country: trip.country,
    startDate: trip.startDate,
    endDate: trip.endDate,
    hero: heroFor(trip),
    credit:
      trip.heroAuthorName && trip.heroAuthorUrl
        ? { authorName: trip.heroAuthorName, authorUrl: trip.heroAuthorUrl }
        : undefined,
  };
}

/**
 * Trips from the API, falling back to the bundled seed.
 *
 * The fallback is deliberate. A traveller opening the app on a plane should
 * still see their itinerary rather than an error, and it keeps the UI
 * demoable before the API is configured. `source` says which one is in use so
 * the caller can surface that when it matters.
 */
export function useTrips(): TripsState {
  const [state, setState] = useState<{
    trips: Trip[];
    items: TripItem[];
    documents: TripDocument[];
    source: DataSource;
    loading: boolean;
    error: string | null;
  }>({
    trips: TRIPS,
    items: TRIP_ITEMS,
    documents: TRIP_DOCUMENTS,
    source: 'bundled',
    loading: isApiConfigured(),
    error: null,
  });

  const load = useCallback(async () => {
    if (!isApiConfigured()) return;

    setState((current) => ({ ...current, loading: true, error: null }));

    try {
      const { trips } = await fetchTrips();
      setState({
        trips: trips.map(toTrip),
        items: trips.flatMap((trip) => trip.items),
        documents: trips.flatMap((trip) => trip.documents.map((d) => ({ ...d }))),
        source: 'api',
        loading: false,
        error: null,
      });
    } catch (error) {
      // Keep whatever is already on screen rather than blanking it.
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : 'Could not load trips.',
      }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { ...state, today: todayString(), refresh: () => void load() };
}
