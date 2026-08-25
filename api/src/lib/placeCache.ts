import { and, eq, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import { type CachedPlace, placeSearchCache } from '@/db/schema';

import { newId } from './ids';
import type { PlaceCandidate, PlaceCategory, PlacesProvider } from './places';

/**
 * Postgres caching for place searches.
 *
 * Caching lives here rather than in the provider, the same way it lives in the
 * weather route rather than in weather.ts: a provider answers questions, and
 * how often it is asked is the caller's business.
 *
 * Postgres rather than `unstable_cache` because this cache has to survive a
 * deploy. Photos can afford to be refetched after a release, since Unsplash is
 * free and the cost of a miss is a slower first paint. A places provider bills
 * per call, so a redeploy that emptied the cache would re-buy every search the
 * app had already paid for, and releases are frequent.
 *
 * One row per (destination, category), holding a growing pool of candidates
 * rather than the answer to one phrasing. See the table comment in schema.ts
 * for why the query text is not part of the key.
 */

/** How long a cached search is good for. Venues and hours move slowly. */
/** Whichever provider is selected, as it appears in the cache key. */
function providerName(): string {
  return process.env.PLACES_PROVIDER?.trim().toLowerCase() || 'stub';
}

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Ceiling on a pool, so a busy destination cannot grow an unbounded row. */
const MAX_POOL = 40;

/** Lowercase and strip accents, so "Sao Paulo" and "São Paulo" share a row. */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function toCandidate(row: CachedPlace): PlaceCandidate {
  return {
    placeId: row.placeId,
    name: row.name,
    address: row.address,
    category: row.category as PlaceCategory,
    // The v3 fields are absent on a row written before they existed, so they
    // fall back rather than arriving undefined. An older row gives a card with
    // no area for a day, which is what a cache should do with its own history.
    area: row.area ?? '',
    rating: row.rating,
    ratingCount: row.ratingCount ?? null,
    priceLevel: row.priceLevel ?? null,
    hours: row.hours,
    hoursByDay: row.hoursByDay ?? [],
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    photoRef: row.photoRef ?? null,
  };
}

/**
 * Candidates for a query, served from Postgres when the pool is fresh.
 *
 * On a hit the query is not consulted: the caller gets the whole pool for that
 * destination and category and picks from it, which is what it would have done
 * with a narrower result set anyway. On a miss the provider is asked, and what
 * it returns is merged into the pool rather than replacing it, so a second
 * search for the same category adds to what the first one bought.
 *
 * Never throws. A cache that cannot be read or written falls back to asking
 * the provider, and a provider that fails returns nothing, which the gate then
 * treats as "nothing verified" rather than as an error.
 */
export async function cachedSearchPlaces(
  provider: PlacesProvider,
  destination: string,
  category: PlaceCategory,
  query: string
): Promise<PlaceCandidate[]> {
  // The provider is part of the key, not just the destination.
  //
  // Ids are only meaningful to the provider that issued them, so a pool cached
  // while the stub was selected is a pool of ids the real provider has never
  // heard of. Serving those after a switch does not fail loudly: the search
  // looks like it worked, and then every single candidate is dropped by the
  // opening hours check, which reads as the planner being unable to verify
  // anything. Keying on the provider makes a switch a cache miss instead.
  const key = `${providerName()}:${fold(destination)}`;

  let pool: CachedPlace[] = [];
  try {
    const row = await db.query.placeSearchCache.findFirst({
      where: and(eq(placeSearchCache.destination, key), eq(placeSearchCache.category, category)),
    });
    if (row) {
      pool = row.results;
      const fresh = row.fetchedAt.getTime() > Date.now() - MAX_AGE_MS;
      if (fresh && pool.length > 0) return pool.map(toCandidate);
    }
  } catch (error) {
    console.error('[drift-api] place cache read failed', error);
  }

  const found = await provider.searchPlaces(query, category, destination);
  if (found.length === 0) {
    // Upstream had nothing, or is down. A stale pool beats an empty one, and
    // an empty one beats an error.
    return pool.map(toCandidate);
  }

  const merged: CachedPlace[] = [];
  const seen = new Set<string>();
  for (const candidate of [...found.map(toCached), ...pool]) {
    if (seen.has(candidate.placeId)) continue;
    seen.add(candidate.placeId);
    merged.push(candidate);
    if (merged.length >= MAX_POOL) break;
  }

  try {
    await db
      .insert(placeSearchCache)
      .values({
        id: newId('pc'),
        destination: key,
        category,
        results: merged,
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [placeSearchCache.destination, placeSearchCache.category],
        // Replaced in place, so the cache stays one row per destination per
        // category rather than growing a row a day.
        set: { results: sql`excluded.results`, fetchedAt: new Date() },
      });
  } catch (error) {
    console.error('[drift-api] place cache write failed', error);
  }

  return merged.map(toCandidate);
}

function toCached(candidate: PlaceCandidate): CachedPlace {
  return {
    placeId: candidate.placeId,
    name: candidate.name,
    address: candidate.address,
    category: candidate.category,
    area: candidate.area,
    rating: candidate.rating,
    ratingCount: candidate.ratingCount,
    priceLevel: candidate.priceLevel,
    hours: candidate.hours,
    photoRef: candidate.photoRef,
    // Kept, because dropping them is silent and expensive: a candidate that
    // comes back from the pool without its hours table sends the gate to a
    // separately billed lookup per place, which is the exact call this whole
    // arrangement exists to avoid.
    hoursByDay: candidate.hoursByDay,
    latitude: candidate.latitude,
    longitude: candidate.longitude,
  };
}

/**
 * A provider with its searches cached, in the provider's own shape.
 *
 * Wrapping rather than changing the call sites keeps the gate and the route
 * talking to a PlacesProvider and nothing else, so the day a real provider
 * lands, nothing above this line changes.
 */
export function withCache(provider: PlacesProvider): PlacesProvider {
  return {
    // Not cached. It is a table lookup on the stub and a coverage question on
    // a real provider, and it gates a button that must never be wrong.
    supportsDestination: (near) => provider.supportsDestination(near),
    searchPlaces: (query, category, near) =>
      cachedSearchPlaces(provider, near, category, query),
    // Opening hours for a specific date and travel times are not cached. They
    // are the verification half of the gate, and a stale answer there is
    // exactly the failure the gate exists to prevent.
    checkOpen: (placeId, isoDate) => provider.checkOpen(placeId, isoDate),
    // Not cached either, and this one is a licence question rather than a
    // correctness one. Detail data is fetched live per open and never stored,
    // so a cache of it would be the exact thing the terms forbid.
    placeDetail: (placeId) => provider.placeDetail(placeId),
    travelTime: (from, to, mode) => provider.travelTime(from, to, mode),
  };
}
