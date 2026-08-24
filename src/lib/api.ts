import type { DateString, ItemType, TimeString } from '@/data/types';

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
};

export type ApiDocument = {
  id: string;
  tripId: string;
  title: string;
  subtitle: string;
  fileUrl: string | null;
};

export type ApiTrip = {
  id: string;
  city: string;
  country: string;
  startDate: DateString;
  endDate: DateString;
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
 * The hero photo a destination would get, before a trip exists.
 *
 * Used by the creation flow to crossfade its backdrop the moment a
 * destination is picked. The lookup has to be server side because
 * UNSPLASH_ACCESS_KEY never reaches the bundle.
 */
export function previewHero(
  city: string,
  country: string
): Promise<{ photo: HeroPreview | null }> {
  const query = new URLSearchParams({ city, country });
  return request(`/api/photos?${query}`);
}

export function fetchTrips(): Promise<{ trips: ApiTrip[] }> {
  return request('/api/trips');
}

export function createTrip(input: {
  city: string;
  country: string;
  startDate: DateString;
  endDate: DateString;
}): Promise<{ trip: ApiTrip }> {
  return request('/api/trips', { method: 'POST', body: JSON.stringify(input) });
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
