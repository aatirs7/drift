import { PHOTO_TTL_MS, issueLinkToken } from './links';
import type {
  OpenCheck,
  PlaceCandidate,
  PlaceCategory,
  PlaceDetail,
  PlacesProvider,
  TravelMode,
} from './places';

/**
 * Google Places, the real provider behind the planner's trust boundary.
 *
 * Follows the convention the other upstream clients use (see geocode.ts and
 * weather.ts): endpoints as module level consts, the key read lazily inside a
 * helper and never at module scope, locally declared all-optional response
 * types, one try/catch per call returning the neutral value, and
 * `cache: 'no-store'` on every fetch. Caching is the caller's job and lives in
 * placeCache.ts.
 *
 * WHAT MAY BE STORED
 *
 * Google's terms permit keeping the place id indefinitely and very little
 * else. So `placeId` is the only field from here that any table holds: it is
 * what an accepted item carries, and everything else on a card or a detail
 * sheet is fetched for the moment it is on screen and then forgotten. The
 * session's dealt hand is the one deliberate exception and it is a cache of
 * text the model wrote, not of Google's data, apart from the name.
 *
 * PHOTOS
 *
 * A photo cannot be hotlinked the way an Unsplash photo can, because the media
 * endpoint needs our key and our key is server side only. So `photoRef` is a
 * path on our own API carrying a signed token, and that route asks Google for
 * a short lived signed image URL and redirects to it. The key never leaves the
 * server and never enters the bundle, which is rule 7.
 *
 * ATTRIBUTION
 *
 * Every photo carries its contributor's name, and the detail sheet renders it.
 * That is a licence term, not polish, exactly like the Unsplash credit line.
 */

const SEARCH_ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';
const PLACE_ENDPOINT = 'https://places.googleapis.com/v1/places';

/** Read lazily, never at module scope, so a value set after import still works. */
function apiKey(): string | null {
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  return key ? key : null;
}

/**
 * What the planner asks for, in Google's vocabulary.
 *
 * `landmark` and `activity` both land on tourist_attraction because an
 * itinerary does not distinguish them: both are somewhere you go and look at
 * something. The difference the app cares about is the item type, which is
 * decided later.
 */
const GOOGLE_TYPES: Record<PlaceCategory, string> = {
  food: 'restaurant',
  activity: 'tourist_attraction',
  hotel: 'hotel',
  landmark: 'tourist_attraction',
  destination: 'locality',
};

/**
 * Google's price enum, as the four marks the detail sheet lights.
 *
 * FREE and INEXPENSIVE both read as one mark rather than zero, because a row
 * showing no marks at all looks like missing data rather than like a cheap
 * place.
 */
const PRICE_LEVELS: Record<string, number> = {
  PRICE_LEVEL_FREE: 1,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

type GooglePeriodPoint = { day?: number; hour?: number; minute?: number };

type GooglePlace = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  shortFormattedAddress?: string;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  primaryTypeDisplayName?: { text?: string };
  location?: { latitude?: number; longitude?: number };
  addressComponents?: { longText?: string; shortText?: string; types?: string[] }[];
  regularOpeningHours?: {
    periods?: { open?: GooglePeriodPoint; close?: GooglePeriodPoint }[];
    weekdayDescriptions?: string[];
  };
  photos?: { name?: string; authorAttributions?: { displayName?: string }[] }[];
};

type SearchResponse = { places?: GooglePlace[] };

/** The fields a card needs. Asking for less is what keeps a search cheap. */
const SEARCH_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.shortFormattedAddress',
  'places.rating',
  'places.userRatingCount',
  'places.priceLevel',
  'places.primaryTypeDisplayName',
  'places.location',
  'places.addressComponents',
  'places.regularOpeningHours',
  'places.photos',
].join(',');

const DETAIL_MASK = SEARCH_MASK.split(',')
  .map((field) => field.replace(/^places\./, ''))
  .join(',');

/**
 * The neighbourhood, as a person would say it.
 *
 * Google returns a ladder of components from the building up to the country.
 * The first of these that is present is the one a traveller would use to say
 * roughly where something is; falling back to the city is better than an empty
 * meta line, and an empty string is better than the country.
 */
const AREA_TYPES = [
  'sublocality_level_1',
  'sublocality',
  'neighborhood',
  'locality',
  'administrative_area_level_2',
];

function areaOf(place: GooglePlace): string {
  const components = place.addressComponents ?? [];
  for (const type of AREA_TYPES) {
    const hit = components.find((component) => component.types?.includes(type));
    if (hit?.longText) return hit.longText;
  }
  return '';
}

/** ISO weekday, 1 Monday to 7 Sunday, from YYYY-MM-DD. */
function isoWeekday(isoDate: string): number {
  const at = new Date(`${isoDate}T00:00:00Z`);
  const day = at.getUTCDay();
  return day === 0 ? 7 : day;
}

/** Google counts days 0 Sunday to 6 Saturday. */
function googleDay(isoDate: string): number {
  return isoWeekday(isoDate) % 7;
}

function hhmm(point: GooglePeriodPoint | undefined): string | null {
  if (point?.hour === undefined) return null;
  const hour = String(point.hour).padStart(2, '0');
  const minute = String(point.minute ?? 0).padStart(2, '0');
  return `${hour}:${minute}`;
}

/**
 * The hours for one weekday, phrased for a person.
 *
 * A place with no periods at all is open ended rather than closed: plenty of
 * landmarks have no gate and no hours, and calling those closed would drop
 * exactly the places a day is usually built around.
 */
function hoursForGoogleDay(place: GooglePlace, day: number): string | null {
  const periods = place.regularOpeningHours?.periods;
  // No periods at all is open ended rather than closed: plenty of landmarks
  // have no gate and no hours, and calling those closed would drop exactly the
  // places a day is usually built around.
  if (!periods || periods.length === 0) return 'open 24 hours';

  const today = periods.filter((period) => period.open?.day === day);
  if (today.length === 0) return null;

  const parts = today
    .map((period) => {
      const from = hhmm(period.open);
      const to = hhmm(period.close);
      if (!from) return null;
      return to ? `${from} to ${to}` : `from ${from}`;
    })
    .filter((part): part is string => part !== null);

  return parts.join(', ') || 'open';
}

function hoursForDay(place: GooglePlace, isoDate: string): OpenCheck {
  const hours = hoursForGoogleDay(place, googleDay(isoDate));
  return hours === null ? { open: false, hours: null } : { open: true, hours };
}

/**
 * A photo reference the client can actually load.
 *
 * Not Google's photo name, and not a URL with our key in it. A path on our own
 * API plus a signed token naming that one photo, which the photo route trades
 * for a short lived signed image URL from Google.
 */
function signPhoto(name: string): string | null {
  const token = issueLinkToken(name, Date.now(), PHOTO_TTL_MS);
  if (!token) return null;
  return `/api/plan/photo?ref=${encodeURIComponent(name)}&token=${encodeURIComponent(token)}`;
}

function photoRefOf(place: GooglePlace): string | null {
  const name = place.photos?.[0]?.name;
  return name ? signPhoto(name) : null;
}

/** Up to three, for the detail sheet. A card only ever shows the first. */
function photoRefsOf(place: GooglePlace, limit = 3): string[] {
  return (place.photos ?? [])
    .slice(0, limit)
    .map((photo) => (photo.name ? signPhoto(photo.name) : null))
    .filter((ref): ref is string => ref !== null);
}

function toCandidate(place: GooglePlace, category: PlaceCategory): PlaceCandidate | null {
  const placeId = place.id;
  const name = place.displayName?.text;
  if (!placeId || !name) return null;

  return {
    placeId,
    name,
    address: place.shortFormattedAddress ?? place.formattedAddress ?? '',
    category,
    area: areaOf(place),
    rating: place.rating ?? null,
    ratingCount: place.userRatingCount ?? null,
    priceLevel: place.priceLevel ? (PRICE_LEVELS[place.priceLevel] ?? null) : null,
    hours: place.regularOpeningHours?.weekdayDescriptions?.[0] ?? null,
    // Both of these arrive with the search and are kept so that verifying a
    // candidate and pacing a day cost nothing further. See PlaceCandidate.
    hoursByDay: [0, 1, 2, 3, 4, 5, 6].map((day) => hoursForGoogleDay(place, day)),
    latitude: place.location?.latitude ?? null,
    longitude: place.location?.longitude ?? null,
    photoRef: photoRefOf(place),
  };
}

/** One place by id, or null. Shared by checkOpen, placeDetail and travelTime. */
async function fetchPlace(placeId: string, key: string): Promise<GooglePlace | null> {
  const response = await fetch(`${PLACE_ENDPOINT}/${encodeURIComponent(placeId)}`, {
    headers: {
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': DETAIL_MASK,
    },
    cache: 'no-store',
  });
  if (!response.ok) return null;
  return (await response.json()) as GooglePlace;
}

/** Kilometres between two points, for the travel time estimate. */
function haversineKm(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number }
): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(to.latitude - from.latitude);
  const dLon = toRad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.latitude)) * Math.cos(toRad(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Rough door to door speeds in km/h, including the waiting and the walking. */
const SPEEDS: Record<TravelMode, number> = { walk: 4.5, transit: 16, drive: 22 };

export const googlePlacesProvider: PlacesProvider = {
  async supportsDestination(near) {
    const key = apiKey();
    if (!key) return false;
    try {
      const places = await searchText(`things to do in ${near}`, 'activity', near, key, 1);
      return places.length > 0;
    } catch {
      return false;
    }
  },

  async searchPlaces(query, category, near) {
    const key = apiKey();
    if (!key) return [];
    try {
      return await searchText(query, category, near, key, 12);
    } catch (error) {
      console.error('[drift-api] places search failed', error);
      return [];
    }
  },

  async checkOpen(placeId, isoDate) {
    const key = apiKey();
    if (!key) return { open: false, hours: null };
    try {
      const place = await fetchPlace(placeId, key);
      // An id the provider does not recognise is not open. It is not a place.
      if (!place?.id) return { open: false, hours: null };
      return hoursForDay(place, isoDate);
    } catch (error) {
      console.error('[drift-api] open check failed', error);
      return { open: false, hours: null };
    }
  },

  async placeDetail(placeId) {
    const key = apiKey();
    if (!key) return null;
    try {
      const place = await fetchPlace(placeId, key);
      if (!place?.id || !place.displayName?.text) return null;

      return {
        placeId: place.id,
        name: place.displayName.text,
        category: place.primaryTypeDisplayName?.text ?? '',
        area: areaOf(place),
        address: place.shortFormattedAddress ?? place.formattedAddress ?? null,
        hours: place.regularOpeningHours?.weekdayDescriptions?.join(', ') ?? null,
        priceLevel: place.priceLevel ? (PRICE_LEVELS[place.priceLevel] ?? null) : null,
        rating: place.rating ?? null,
        ratingCount: place.userRatingCount ?? null,
        photoRef: photoRefOf(place),
        photoRefs: photoRefsOf(place),
        photoAttribution: place.photos?.[0]?.authorAttributions?.[0]?.displayName ?? null,
      } satisfies PlaceDetail;
    } catch (error) {
      console.error('[drift-api] place detail failed', error);
      return null;
    }
  },

  /**
   * An estimate from the straight line distance, not a routed time.
   *
   * The Routes API would answer this properly and is a second product to
   * enable, a second key restriction to maintain and a second thing to be
   * billed for, to refine a number the model uses to decide whether two places
   * belong in the same morning. The estimate is deliberately conservative and
   * is the honest shape of what it is.
   *
   * Null when either place is unknown, because null is not zero: a caller that
   * cannot get a time must pace the day carefully rather than assume the two
   * places are next door.
   */
  async travelTime(fromPlaceId, toPlaceId, mode) {
    const key = apiKey();
    if (!key) return null;
    try {
      const [from, to] = await Promise.all([
        fetchPlace(fromPlaceId, key),
        fetchPlace(toPlaceId, key),
      ]);
      const a = from?.location;
      const b = to?.location;
      if (a?.latitude === undefined || b?.latitude === undefined) return null;
      if (a.longitude === undefined || b.longitude === undefined) return null;

      const km = haversineKm(
        { latitude: a.latitude, longitude: a.longitude },
        { latitude: b.latitude, longitude: b.longitude }
      );
      // Streets are not straight lines, so the distance is padded before it is
      // turned into minutes, and nothing is ever less than five.
      const minutes = Math.round(((km * 1.35) / SPEEDS[mode]) * 60);
      return Math.max(5, minutes);
    } catch (error) {
      console.error('[drift-api] travel time failed', error);
      return null;
    }
  },
};

/** One text search. Separated so supportsDestination can ask for a single hit. */
async function searchText(
  query: string,
  category: PlaceCategory,
  near: string,
  key: string,
  max: number
): Promise<PlaceCandidate[]> {
  const response = await fetch(SEARCH_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': SEARCH_MASK,
    },
    // The destination goes in the query rather than as a location bias,
    // because the trip stores a city name and not a coordinate, and asking
    // Google to read "Kyoto, Japan" is more reliable than geocoding it here
    // first and then biasing by a radius that would have to be guessed.
    body: JSON.stringify({
      textQuery: `${query} in ${near}`,
      includedType: GOOGLE_TYPES[category],
      maxResultCount: max,
      languageCode: 'en',
    }),
    cache: 'no-store',
  });

  if (!response.ok) {
    console.error('[drift-api] places search rejected', response.status, await response.text());
    return [];
  }

  const body = (await response.json()) as SearchResponse;
  return (body.places ?? [])
    .map((place) => toCandidate(place, category))
    .filter((candidate): candidate is PlaceCandidate => candidate !== null);
}
