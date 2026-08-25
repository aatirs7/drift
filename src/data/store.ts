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
  createDocument,
  createItem,
  createTrip,
  deleteDocument,
  deleteItem,
  deleteTrip,
  fetchTrips,
  isApiConfigured,
  renameDocument,
  updateTrip,
} from '@/lib/api';
import { todayString } from '@/lib/dates';
import { requestPermission } from '@/lib/notifications';
import { DEFAULT_HERO, HERO_FALLBACKS, TRIPS, TRIP_DOCUMENTS, TRIP_ITEMS } from './seed';
import type {
  DateString,
  ItemMeta,
  ItemSource,
  ItemType,
  TimeString,
  Trip,
  TripDocument,
  TripItem,
} from './types';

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
  /** What kind of trip this is, in the traveller's words. Creation stage three. */
  taste?: string;
};

export type NewItemInput = {
  date: DateString;
  /** Empty when the user did not set one. Those items sort last in a day. */
  time: TimeString;
  type: ItemType;
  title: string;
  subtitle: string;
  /** The structured fields, when the user filled any in. */
  meta?: ItemMeta | null;
  /** A verified place, when one is known. The planner sets this. */
  placeId?: string | null;
  /** Defaults to manual server side. The planner sends 'suggested'. */
  source?: ItemSource;
};

export type NewDocumentInput = {
  title: string;
  /** The blob URL, already uploaded by the time this is called. */
  fileUrl: string;
  fileType: string;
  fileSize: number;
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
  /** Rewrite what kind of trip this is. From the planner's results screen. */
  setTaste: (tripId: string, taste: string) => void;
  removeTrip: (id: string) => void;
  removeItem: (id: string) => void;
  /** The upload has already happened. This records the row. */
  addDocument: (tripId: string, input: NewDocumentInput) => Promise<void>;
  renameDoc: (id: string, title: string) => void;
  removeDocument: (id: string) => void;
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
    timezone: trip.timezone,
    taste: trip.taste ?? null,
    hero: heroFor(trip),
    planSupported: trip.planSupported ?? false,
    planSessions: trip.planSessions ?? [],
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
    // No timezone yet: the server resolves it inside this POST, and the
    // response below is what fills it in.
    const optimistic: Trip = {
      id: tempId('trip'),
      ...input,
      // Stored as null when empty, the same rule the server applies, so the
      // optimistic row and the row that replaces it answer "has a taste"
      // identically and the planner does not change its mind mid flight.
      taste: input.taste?.trim() || null,
      // A trip one second old has never been planned.
      planSessions: [],
      hero: DEFAULT_HERO,
      timezone: null,
    };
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

      // The moment to ask, and the only one. There is now a trip to be
      // reminded about, which is the difference between a permission prompt
      // that makes sense and one that arrives before the app has done
      // anything. Not awaited: the caller is navigating to the new trip, and
      // the prompt is allowed to land over it.
      void requestPermission();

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
    const optimistic: TripItem = {
      id: tempId('item'),
      tripId,
      sortOrder: 0,
      ...input,
      meta: input.meta ?? null,
    };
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

  /**
   * Change the trip's taste, from "Make this the trip's taste".
   *
   * Optimistic and not awaited, like addItem: the user is mid planning and the
   * only thing this changes is what future days start from. A failure rolls
   * the words back rather than leaving the screen claiming something the
   * server never accepted.
   */
  const setTaste = useCallback((tripId: string, taste: string) => {
    const before = latest.current.trips.find((t) => t.id === tripId)?.taste ?? null;
    const next = taste.trim() || null;

    setData((current) => ({
      ...current,
      trips: current.trips.map((t) => (t.id === tripId ? { ...t, taste: next } : t)),
      error: null,
    }));

    if (!isApiConfigured()) return;

    void updateTrip(tripId, { taste: next }).catch((error: unknown) => {
      setData((current) => ({
        ...current,
        trips: current.trips.map((t) => (t.id === tripId ? { ...t, taste: before } : t)),
        error: message(error, 'Could not save what kind of trip this is.'),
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

  /**
   * Records an already uploaded file as a document.
   *
   * Awaited rather than optimistic, unlike everything else here. The row is
   * the only thing that makes an uploaded blob findable, so the sheet has to
   * know whether it saved before it closes. A rejection leaves nothing behind
   * on screen, which is what "nothing partial saved" means.
   */
  const addDocument = useCallback(async (tripId: string, input: NewDocumentInput) => {
    if (!isApiConfigured()) return;

    try {
      const { document } = await createDocument(tripId, input);
      setData((current) => ({
        ...current,
        documents: [...current.documents, document],
        error: null,
      }));
    } catch (error) {
      setData((current) => ({
        ...current,
        error: message(error, 'Could not save the document.'),
      }));
      throw error;
    }
  }, []);

  const renameDoc = useCallback((id: string, title: string) => {
    const before = latest.current.documents.find((d) => d.id === id);

    setData((current) => ({
      ...current,
      documents: current.documents.map((d) => (d.id === id ? { ...d, title } : d)),
      error: null,
    }));

    if (!isApiConfigured()) return;

    void renameDocument(id, title).catch((error: unknown) => {
      setData((current) => ({
        ...current,
        documents: current.documents.map((d) => (d.id === id && before ? before : d)),
        error: message(error, 'Could not rename the document.'),
      }));
    });
  }, []);

  const removeDocument = useCallback((id: string) => {
    const restore = latest.current.documents.find((d) => d.id === id);

    setData((current) => ({
      ...current,
      documents: current.documents.filter((d) => d.id !== id),
      error: null,
    }));

    if (!isApiConfigured()) return;

    void deleteDocument(id).catch((error: unknown) => {
      setData((current) => ({
        ...current,
        documents: restore ? [...current.documents, restore] : current.documents,
        error: message(error, 'Could not delete the document.'),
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
      setTaste,
      removeTrip,
      removeItem,
      addDocument,
      renameDoc,
      removeDocument,
    }),
    [
      data,
      load,
      addTrip,
      addItem,
      setTaste,
      removeTrip,
      removeItem,
      addDocument,
      renameDoc,
      removeDocument,
    ]
  );

  return createElement(TripsContext.Provider, { value }, children);
}

export function useTrips(): TripsState {
  const value = useContext(TripsContext);
  if (!value) throw new Error('useTrips must be used inside a TripsProvider.');
  return value;
}
