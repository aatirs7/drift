import { desc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { seededPlaces } from '@/db/schema';
import type { PlaceCandidate } from './places';

/**
 * The landmarks a city has already been seeded with.
 *
 * These are ours: Wikidata facts and Commons photographs, stored under
 * licences that permit it, written up once at seed time. Consulting them
 * before Google is what makes the famous half of a city instant and free,
 * and it is the only part of the planner that does not cost anything per
 * request.
 *
 * WHAT THEY ARE NOT
 *
 * They are not a substitute for the provider. A landmark table knows nothing
 * about a coffee bar that opened last spring, and it never will, so Google
 * still answers everything except the monuments. And it knows nothing about
 * today: opening hours are the one fact here that goes stale, so a seeded
 * place says nothing about its hours unless it has been matched to a provider
 * id that can be checked live at deal time. Saying nothing is the honest
 * option, and the card already renders without an opening time.
 */

/** Folded the same way the place cache folds a destination. */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export type SeededCandidate = PlaceCandidate & {
  /** Written at seed time, in the app's voice. The model may use it as is. */
  seededDescription: string;
  photoLicense: string | null;
  photoSourceUrl: string | null;
};

/**
 * Every seeded landmark for a destination, most written about first.
 *
 * Returns an empty list for a city that has not been seeded, which is almost
 * all of them, and the planner then behaves exactly as it did before.
 */
export async function seededFor(destination: string): Promise<SeededCandidate[]> {
  try {
    const rows = await db
      .select()
      .from(seededPlaces)
      .where(eq(seededPlaces.destination, fold(destination)))
      .orderBy(desc(seededPlaces.sitelinks));

    return rows.map((row) => ({
      // The Wikidata id stands in for a provider id. It is stable, it is ours,
      // and prefixing it keeps it from ever being mistaken for a Google one.
      placeId: row.placeId ?? `wd:${row.wikidataId}`,
      name: row.name,
      address: '',
      category: row.category === 'activity' ? 'activity' : 'landmark',
      area: row.area,
      rating: null,
      ratingCount: null,
      priceLevel: null,
      hours: null,
      // Deliberately empty. Nothing here knows today's opening times, and the
      // gate treats an empty table as "ask the provider", which for an
      // unmatched landmark means it simply carries no opening time.
      hoursByDay: [],
      latitude: row.latitude,
      longitude: row.longitude,
      photoRef: row.photoUrl,
      seededDescription: row.description,
      photoLicense: row.photoLicense,
      photoSourceUrl: row.photoSourceUrl,
    }));
  } catch (error) {
    console.error('[drift-api] seeded lookup failed', error);
    return [];
  }
}

/** Whether an ask is the kind a landmark table can answer. */
export function wantsSights(ask: string): boolean {
  return /sight|landmark|museum|histor|architect|monument|church|cathedral|castle|park|classic|famous|tourist|first time|see/i.test(
    ask
  );
}
