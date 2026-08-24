import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import type { ImageSourcePropType } from 'react-native';

import {
  type ApiTrip,
  createItem,
  createTrip,
  deleteItem,
  deleteTrip,
  fetchTrips,
  isApiConfigured,
} from '@/lib/api';
import { todayString } from '@/lib/dates';
import { DEFAULT_HERO, HERO_FALLBACKS, TRIPS, TRIP_DOCUMENTS, TRIP_ITEMS } from './seed';
import type { DateString, ItemType, TimeString, Trip, TripDocument, TripItem } from './types';

/**
 * Whether to start from the bundled demo trips instead of an empty list.
 *
 * Off unless explicitly asked for, and impossible to switch on in a production
 * build: `__DEV__` is false there and Metro strips the branch entirely, so the
 * seed cannot ship no matter what the environment says. It exists for
 * screenshots and QA.
 *
 * Showing invented trips to a real user is worse than showing nothing. They
 * cannot tell which of them are theirs, which is exactly the problem this
 * flag was introduced to fix.
 */
const USE_SEED = __DEV__ && process.env.EXPO_PUBLIC_USE_SEED === '1';

export type DataSource = 'api' | 'seed' | 'empty';

export type NewTripInput = {
  city: string;
  country: string;
  startDate: DateString;
  endDate: DateString;
};

export type NewItemInput = {
  date: DateString;
  /** Empty when the user did not set one. Those items sort last in a day. */
  time: TimeString;
  type: ItemType;
  title: string;
  subtitle: string;
};

export type TripsState = {
  trips: Trip[];
  items: TripItem[];
  documents: TripDocument[];
  today: DateString;
  source: DataSource;
  loading: boolean;
  /** Set when the API was configured but could not be reached. */
  error: string | null;
  /** True when the last load failed, so the UI can say so instead of lying. */
  offline: boolean;
  refresh: () => void;
  /** Resolves to the created trip's id, so the caller can navigate to it. */
  addTrip: (input: NewTripInput) => Promise<string>;
  addItem: (tripId: string, input: NewItemInput) => void;
  removeTrip: (id: string) => void;
  removeItem: (id: string) => void;
};

type Data = {
  trips: Trip[];
  items: TripItem[];
  documents: TripDocument[];
  source: DataSource;
  loading: boolean;
  error: string | null;
  offline: boolean;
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

/** Ids for optimistic rows, replaced by the server id once the POST returns. */
let pending = 0;
function tempId(prefix: string): string {
  pending += 1;
  return `pending-${prefix}-${pending}`;
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

const TripsContext = createContext<TripsState | null>(null);

/**
 * Trips from the API, falling back to the bundled seed.
 *
 * The fallback is deliberate. A traveller opening the app on a plane should
 * still see their itinerary rather than an error, and it keeps the UI demoable
 * before the API is configured. `source` says which one is in use so the
 * caller can surface that when it matters.
 *
 * This is a provider rather than a per screen hook because writes have to be
 * visible everywhere at once. Adding a trip on Trip Detail has to show up on
 * Home without a refetch, and deleting one has to remove it from both.
 *
 * Writes are optimistic: the row goes into state immediately, the request
 * follows, and a failure rolls the row back and surfaces the error rather than
 * leaving the list lying.
 */
export function TripsProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>({
    trips: USE_SEED ? TRIPS : [],
    items: USE_SEED ? TRIP_ITEMS : [],
    documents: USE_SEED ? TRIP_DOCUMENTS : [],
    source: USE_SEED ? 'seed' : 'empty',
    loading: isApiConfigured(),
    error: null,
    offline: false,
  });

  const load = useCallback(async () => {
    if (!isApiConfigured()) return;

    setData((current) => ({ ...current, loading: true, error: null }));

    try {
      const { trips } = await fetchTrips();
      setData({
        trips: trips.map(toTrip),
        items: trips.flatMap((trip) => trip.items),
        documents: trips.flatMap((trip) => trip.documents.map((d) => ({ ...d }))),
        source: 'api',
        loading: false,
        error: null,
        offline: false,
      });
    } catch (error) {
      // Keep whatever is already on screen rather than blanking it, and say
      // the load failed. There is no cache yet, so on a cold start this means
      // an empty list plus an offline note, never invented trips.
      setData((current) => ({
        ...current,
        loading: false,
        error: message(error, 'Could not load trips.'),
        offline: true,
      }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A snapshot for rolling back a failed delete. Kept in a ref rather than
  // read inside a state updater, which must stay free of side effects.
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  }, [data]);

  const addTrip = useCallback(async (input: NewTripInput): Promise<string> => {
    const optimistic: Trip = { id: tempId('trip'), ...input, hero: DEFAULT_HERO };
    setData((current) => ({ ...current, trips: [...current.trips, optimistic], error: null }));

    // Nothing to reconcile against, so the temporary id is the only id.
    if (!isApiConfigured()) return optimistic.id;

    // The row is inserted optimistically above so the list updates instantly,
    // but the id is awaited: the caller navigates straight to the new trip and
    // would land on a screen that no longer exists once the real id arrives.
    // The hero photo is fetched server side inside this POST, so the response
    // is also what swaps the placeholder for the real image.
    try {
      const { trip } = await createTrip(input);
      setData((current) => ({
        ...current,
        trips: current.trips.map((t) => (t.id === optimistic.id ? toTrip(trip) : t)),
      }));
      return trip.id;
    } catch (error) {
      setData((current) => ({
        ...current,
        trips: current.trips.filter((t) => t.id !== optimistic.id),
        error: message(error, 'Could not save the trip.'),
      }));
      throw error;
    }
  }, []);

  const addItem = useCallback((tripId: string, input: NewItemInput) => {
    const optimistic: TripItem = { id: tempId('item'), tripId, sortOrder: 0, ...input };
    setData((current) => ({ ...current, items: [...current.items, optimistic], error: null }));

    if (!isApiConfigured()) return;

    void createItem(tripId, input)
      .then(({ item }) => {
        setData((current) => ({
          ...current,
          items: current.items.map((i) => (i.id === optimistic.id ? item : i)),
        }));
      })
      .catch((error: unknown) => {
        setData((current) => ({
          ...current,
          items: current.items.filter((i) => i.id !== optimistic.id),
          error: message(error, 'Could not save the item.'),
        }));
      });
  }, []);

  const removeTrip = useCallback((id: string) => {
    const before = latest.current;

    setData((current) => ({
      ...current,
      trips: current.trips.filter((t) => t.id !== id),
      items: current.items.filter((i) => i.tripId !== id),
      documents: current.documents.filter((d) => d.tripId !== id),
      error: null,
    }));

    if (!isApiConfigured()) return;

    void deleteTrip(id).catch((error: unknown) => {
      setData((current) => ({
        ...current,
        trips: before.trips,
        items: before.items,
        documents: before.documents,
        error: message(error, 'Could not delete the trip.'),
      }));
    });
  }, []);

  const removeItem = useCallback((id: string) => {
    const restore = latest.current.items.find((i) => i.id === id);

    setData((current) => ({
      ...current,
      items: current.items.filter((i) => i.id !== id),
      error: null,
    }));

    if (!isApiConfigured()) return;

    void deleteItem(id).catch((error: unknown) => {
      setData((current) => ({
        ...current,
        items: restore ? [...current.items, restore] : current.items,
        error: message(error, 'Could not delete the item.'),
      }));
    });
  }, []);

  const value = useMemo<TripsState>(
    () => ({
      ...data,
      today: todayString(),
      refresh: () => void load(),
      addTrip,
      addItem,
      removeTrip,
      removeItem,
    }),
    [data, load, addTrip, addItem, removeTrip, removeItem]
  );

  return createElement(TripsContext.Provider, { value }, children);
}

export function useTrips(): TripsState {
  const value = useContext(TripsContext);
  if (!value) throw new Error('useTrips must be used inside a TripsProvider.');
  return value;
}
