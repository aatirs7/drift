/**
 * Destination lookup for the two facts a trip needs about where it is going:
 * an IANA timezone and a coordinate.
 *
 * Both come from one Open-Meteo geocoding call at trip creation, because both
 * are properties of the destination and a destination does not move. Nothing
 * downstream ever geocodes again: notifications read the stored zone and the
 * forecast reads the stored coordinate.
 *
 * Open-Meteo is free, keyless and requires no attribution. A failure here is
 * never fatal. A trip with no zone falls back to device local scheduling and a
 * trip with no coordinate simply shows no weather, which is exactly what the
 * weather rules ask for anyway.
 *
 * Note: api/src/app/api/destinations/route.ts calls the same upstream service
 * for search. The two are deliberately separate, because search ranks and
 * filters many candidates for a human to choose between, and this takes the
 * single best match for a city and country the user already picked.
 */

const ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';

export type Place = {
  /** IANA zone, for example Asia/Tokyo. */
  timezone: string;
  latitude: number;
  longitude: number;
};

type GeocodeResponse = {
  results?: Array<{
    name?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
    timezone?: string;
    feature_code?: string;
  }>;
};

/** Lowercase and strip accents, so "Sao Paulo" matches "São Paulo". */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * The timezone and coordinate for a city and country.
 *
 * Returns null when the lookup fails or nothing matches. Callers must treat
 * that as ordinary, not as an error.
 */
export async function resolvePlace(city: string, country: string): Promise<Place | null> {
  const params = new URLSearchParams({
    name: city,
    count: '10',
    language: 'en',
    format: 'json',
  });

  try {
    const response = await fetch(`${ENDPOINT}?${params}`, { cache: 'no-store' });
    if (!response.ok) return null;

    const payload = (await response.json()) as GeocodeResponse;
    const results = payload.results ?? [];

    // Prefer the result whose country also matches, since city names repeat
    // across the world and Kyoto, Japan is not Kyoto Gardens, Florida. Fall
    // back to the first populated place so a country spelled differently
    // upstream still yields a usable zone.
    const wanted = fold(country);
    const settlements = results.filter((r) => r.feature_code?.startsWith('PPL'));
    const match =
      settlements.find((r) => r.country && fold(r.country) === wanted) ?? settlements[0];

    if (!match?.timezone || match.latitude === undefined || match.longitude === undefined) {
      return null;
    }

    return {
      timezone: match.timezone,
      latitude: match.latitude,
      longitude: match.longitude,
    };
  } catch {
    return null;
  }
}
