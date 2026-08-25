import type {
  PlaceDetail,
  PlanSessionStatus,
  PlanSessionSummary,
} from '@/data/planBlocks';
import type { DateString, ItemMeta, ItemSource, ItemType, TimeString } from '@/data/types';
import { currentOwner } from './lock';

/**
 * Client for the Drift API.
 *
 * The bearer token ships inside the app bundle, which means it is extractable
 * by anyone who downloads the build. That is an accepted, temporary tradeoff:
 * it keeps the database from being world writable while Clerk is deferred, and
 * nothing behind it is per user or sensitive. Do not put anything sensitive
 * behind this token, and drop it the moment real auth lands.
 */

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? '';
const API_KEY = process.env.EXPO_PUBLIC_API_KEY ?? '';

/** Shapes returned by the API. Dates and times stay plain strings throughout. */
export type ApiTripItem = {
  id: string;
  tripId: string;
  date: DateString;
  time: TimeString;
  type: ItemType;
  title: string;
  subtitle: string;
  sortOrder: number;
  meta: ItemMeta | null;
  placeId: string | null;
  source: ItemSource;
};

export type ApiDocument = {
  id: string;
  tripId: string;
  title: string;
  subtitle: string;
  fileUrl: string | null;
  fileType: string | null;
  fileSize: number | null;
};

export type ApiTrip = {
  id: string;
  /** Whether the places provider covers this destination. Gates the planner. */
  planSupported?: boolean;
  city: string;
  country: string;
  startDate: DateString;
  endDate: DateString;
  /** IANA zone, resolved server side at creation. Scheduling only. */
  timezone: string | null;
  /**
   * The traveller's own words about the trip, from creation stage three.
   *
   * Null or empty means the planner opens on its intent screen. Anything else
   * is the standing ask and that screen is skipped.
   */
  taste: string | null;
  /**
   * Plans left in progress on this trip, one per day at most.
   *
   * Travels on the trip for the same reason planSupported does: the resume
   * card has to draw at first paint. A card that appears a moment after the
   * empty state has already drawn is a flicker, not a feature.
   */
  planSessions?: PlanSessionSummary[];
  heroImageUrl: string | null;
  heroAuthorName: string | null;
  heroAuthorUrl: string | null;
  items: ApiTripItem[];
  documents: ApiDocument[];
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function isApiConfigured(): boolean {
  return BASE_URL.length > 0 && API_KEY.length > 0;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!isApiConfigured()) {
    throw new ApiError('API is not configured. Set EXPO_PUBLIC_API_URL and EXPO_PUBLIC_API_KEY.', 0);
  }

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        // Which account this is for. Separation, not privacy: the token is
        // shared, so the server believes this rather than verifying it. See
        // ownerId in api/src/lib/auth.ts.
        'X-Drift-Owner': currentOwner(),
        'Content-Type': 'application/json',
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError('Could not reach the server.', 0);
  }

  if (!response.ok) {
    throw new ApiError(`Request failed (${response.status})`, response.status);
  }

  return (await response.json()) as T;
}

export type ApiDestination = { city: string; country: string };

/** Global destination search, backed by geocoding on the server. */
export function searchDestinations(query: string): Promise<{ destinations: ApiDestination[] }> {
  return request(`/api/destinations?q=${encodeURIComponent(query)}`);
}

export type HeroPreview = {
  photoId: string;
  imageUrl: string;
  authorName: string;
  authorUrl: string;
};

/**
 * Photos of a destination, for the rotating hero on Home.
 *
 * The lookup has to be server side because UNSPLASH_ACCESS_KEY never reaches
 * the bundle. The server caches the set, so calling this on every launch is
 * cheap and does not eat the shared Unsplash quota.
 */
export function fetchHeroPhotos(
  city: string,
  country: string,
  count: number
): Promise<{ photos: HeroPreview[] }> {
  const query = new URLSearchParams({ city, country, count: String(count) });
  return request(`/api/photos?${query}`);
}

/**
 * Reports the photo actually on screen, which Unsplash requires.
 *
 * Fire and forget. The server dedupes, so calling it more than once for the
 * same photo costs nothing and never double counts the photographer.
 */
export function markPhotoUsed(photoId: string): Promise<{ reported: string | null }> {
  return request('/api/photos/used', {
    method: 'POST',
    body: JSON.stringify({ photoId }),
  });
}

export function fetchTrips(): Promise<{ trips: ApiTrip[] }> {
  return request('/api/trips');
}

export function createTrip(input: {
  city: string;
  country: string;
  startDate: DateString;
  endDate: DateString;
  taste?: string;
}): Promise<{ trip: ApiTrip }> {
  return request('/api/trips', { method: 'POST', body: JSON.stringify(input) });
}

/**
 * Change what a trip is, after it exists.
 *
 * Today only the taste needs this, from "Make this the trip's taste" on the
 * planner's results screen. Null clears it, which is why the field is nullable
 * rather than merely optional.
 */
export function updateTrip(
  id: string,
  input: { taste?: string | null }
): Promise<{ trip: ApiTrip }> {
  return request(`/api/trips/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteTrip(id: string): Promise<{ deleted: string }> {
  return request(`/api/trips/${id}`, { method: 'DELETE' });
}

export function createItem(
  tripId: string,
  input: {
    date: DateString;
    time: TimeString;
    type: ItemType;
    title: string;
    subtitle?: string;
    meta?: ItemMeta | null;
    placeId?: string | null;
    source?: ItemSource;
  }
): Promise<{ item: ApiTripItem }> {
  return request(`/api/trips/${tripId}/items`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function deleteItem(id: string): Promise<{ deleted: string }> {
  return request(`/api/items/${id}`, { method: 'DELETE' });
}

/** One day of forecast. Celsius, converted for display on the device. */
export type ApiWeatherDay = {
  date: DateString;
  tempC: number;
  /** WMO weather interpretation code. */
  code: number;
};

/**
 * Forecast for a trip's days inside the next 10 days.
 *
 * Always resolves. The server answers an out of range trip, a trip with no
 * coordinate and an unreachable provider all the same way, with an empty list,
 * because weather is never allowed to surface an error.
 */
export function fetchWeather(tripId: string): Promise<{ days: ApiWeatherDay[] }> {
  return request(`/api/weather?tripId=${encodeURIComponent(tripId)}`);
}

/**
 * The trip's standing taste, in the user's own words.
 *
 * Written from creation stage three and from the results feed's "Make this
 * the trip's taste" link. Empty clears it, which puts the intent screen back
 * in front of the next day planned.
 */
export function updateTripTaste(id: string, taste: string): Promise<{ trip: ApiTrip }> {
  return request(`/api/trips/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ taste }),
  });
}

/**
 * Everything about one place, for the detail sheet.
 *
 * Fetched live on every open and never stored. The provider's terms permit
 * keeping the id and essentially nothing else, so there is deliberately no
 * cache here and no place for one to be added: `placeId` is the only field in
 * the answer that is allowed to reach the database, and it reaches it on an
 * accepted item rather than through this call.
 */
export function fetchPlaceDetail(placeId: string): Promise<{ place: PlaceDetail }> {
  return request(`/api/plan/place?placeId=${encodeURIComponent(placeId)}`);
}

/**
 * The active plan session for one day, or null.
 *
 * Null is the ordinary answer and not a failure: most days have never been
 * planned. The server also expires stale sessions on this read, which is why
 * there is no cron anywhere near this feature.
 */
export function fetchPlanSession(
  tripId: string,
  date: DateString
): Promise<{ session: PlanSessionSummary | null }> {
  const query = new URLSearchParams({ tripId, date });
  return request(`/api/plan/session?${query}`);
}

/**
 * Ends a session, one way or the other.
 *
 * 'abandoned' is Discard plan, and 'completed' is what Add day to trip leaves
 * behind once the items are written. Neither touches trip_items: abandoning
 * writes nothing to the itinerary, ever, and completing is a note that the
 * items already are the record.
 */
export function updatePlanSession(
  sessionId: string,
  status: Extract<PlanSessionStatus, 'abandoned' | 'completed'>
): Promise<{ id: string; status: PlanSessionStatus }> {
  return request('/api/plan/session', {
    method: 'PATCH',
    body: JSON.stringify({ sessionId, status }),
  });
}

/**
 * Tell the session which places are picked.
 *
 * Picks are the whole value of a resume: without them the card comes back
 * saying a plan is in progress and nothing was chosen, which is worse than no
 * card at all. The server filters what it is sent against the hand it dealt,
 * so this cannot smuggle in a place the gate never vouched for.
 */
export function savePlanPicks(
  sessionId: string,
  placeIds: string[]
): Promise<{ id: string; status: PlanSessionStatus }> {
  return request('/api/plan/session', {
    method: 'PATCH',
    body: JSON.stringify({ sessionId, placeIds }),
  });
}

export function abandonPlanSession(sessionId: string) {
  return updatePlanSession(sessionId, 'abandoned');
}

export function completePlanSession(sessionId: string) {
  return updatePlanSession(sessionId, 'completed');
}

/**
 * An image source for a provider photo reference, or null when there is none.
 *
 * A reference is not a URL, and resolving one needs a provider key that never
 * reaches the bundle, so the bytes come back through the API like a document
 * does. The bearer token rides in a header rather than the query string
 * because expo-image can send headers and a URL ends up in logs and caches.
 *
 * Null whenever the provider has no photograph to offer, in which case every
 * surface that would show one draws its monochrome field instead. The stub
 * provider answers null for everything, so that is the whole app until a real
 * provider is configured.
 */
export type PhotoSize = 'thumb' | 'card' | 'full';

export function placePhotoSource(
  photoRef: string | null | undefined,
  size: PhotoSize = 'card'
): { uri: string } | null {
  if (!photoRef || !isApiConfigured()) return null;
  // Already a path on our API with its own signed token in it, because an
  // Image cannot send an Authorization header. All that is missing is where
  // the API lives, and how big the picture needs to be: a 34pt square in a
  // row does not want the same file as a photograph filling a card. A
  // reference that is somehow absolute is left alone.
  const base = photoRef.startsWith('http') ? photoRef : `${BASE_URL}${photoRef}`;
  return { uri: `${base}&s=${size}` };
}

export function createDocument(
  tripId: string,
  input: {
    title: string;
    subtitle?: string;
    fileUrl: string;
    fileType: string;
    fileSize: number;
  }
): Promise<{ document: ApiDocument }> {
  return request(`/api/trips/${tripId}/documents`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function renameDocument(id: string, title: string): Promise<{ document: ApiDocument }> {
  return request(`/api/documents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  });
}

/**
 * A short lived URL the system browser can open for one document.
 *
 * Documents live in a private blob store, so their stored URL is not readable
 * on its own. This asks, with our normal auth, for a five minute link that
 * carries its own signed token, because the browser cannot send a header.
 */
export function documentLink(id: string): Promise<{ url: string; expiresInMs: number }> {
  return request(`/api/documents/${id}/link`);
}

/** Deletes the row and, server side, the blob behind it. */
export function deleteDocument(id: string): Promise<{ deleted: string }> {
  return request(`/api/documents/${id}`, { method: 'DELETE' });
}

/**
 * A signed URL for uploading one document straight to Vercel Blob.
 *
 * The bytes never come through this API, because a Vercel function cannot
 * accept a body over 4.5 MB and a document may be 20 MB. `uploadUrl` is
 * single use, expires within the hour, and is scoped to this one pathname,
 * content type and size. `fileUrl` is where the file will be readable.
 */
export function requestUploadUrl(input: {
  tripId: string;
  filename: string;
  contentType: string;
  size: number;
}): Promise<{ uploadUrl: string; fileUrl: string }> {
  return request('/api/documents/upload', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
