import { requireAuth } from '@/lib/auth';
import { ok, serverError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Destination search.
 *
 * Backed by Open-Meteo's geocoding API: free, keyless, no attribution
 * requirement, and global down to small towns. The app used to search a
 * hardcoded list of fifty cities, which missed anywhere that was not a capital.
 *
 * Results are shaped down to the two fields a trip actually stores, city and
 * country. Everything else Open-Meteo returns is dropped here rather than in
 * the client, so the client never sees a shape it does not use.
 */

const ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
const LIMIT = 8;

/**
 * Lowercase and strip accents, so "san seb" matches "San Sebastian".
 */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

type GeocodeResponse = {
  results?: Array<{
    name?: string;
    country?: string;
    admin1?: string;
    feature_code?: string;
  }>;
};

export async function GET(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const query = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  // One and two letter queries match almost everything and are never useful.
  if (query.length < 2) return ok({ destinations: [] });

  const params = new URLSearchParams({
    name: query,
    count: String(LIMIT * 3),
    language: 'en',
    format: 'json',
  });

  try {
    const response = await fetch(`${ENDPOINT}?${params}`, { cache: 'no-store' });
    // An upstream failure is an empty result, not an error. The client falls
    // back to its bundled list, so a search still works offline.
    if (!response.ok) return ok({ destinations: [] });

    const payload = (await response.json()) as GeocodeResponse;

    const needle = fold(query);
    const seen = new Set<string>();
    const starts: Array<{ city: string; country: string }> = [];
    const contains: Array<{ city: string; country: string }> = [];

    for (const result of payload.results ?? []) {
      const city = result.name?.trim();
      const country = result.country?.trim();
      if (!city || !country) continue;

      // Settlements only. Open-Meteo also returns airports, heliports and
      // monuments, and "Kyoto Heliport" is not a destination you take a trip
      // to. Populated places are the PPL family of feature codes.
      if (!result.feature_code?.startsWith('PPL')) continue;

      // Open-Meteo matches alternate names too, which is how a search for
      // Brighton returns Kansasville. If the name does not contain what was
      // typed, it is not a result the user can make sense of.
      const name = fold(city);
      if (!name.includes(needle)) continue;

      // The same place comes back once per administrative level.
      const key = `${name}|${fold(country)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      (name.startsWith(needle) ? starts : contains).push({ city, country });
    }

    return ok({ destinations: [...starts, ...contains].slice(0, LIMIT) });
  } catch {
    return ok({ destinations: [] });
  }
}
