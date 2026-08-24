/**
 * Backfills trips.timezone, trips.latitude and trips.longitude.
 *
 * Trips created before the geocode landed have none of the three. Notifications
 * fall back to device local without a zone and weather shows nothing without a
 * coordinate, so neither is broken by the gap, but both are wrong or missing
 * until this has run.
 *
 * Safe to run repeatedly. It only touches rows that are actually missing a
 * zone, so a second run is a no-op and a trip whose lookup failed is retried
 * next time rather than being marked done.
 *
 * Run: npm run db:backfill
 */

import { eq, isNull } from 'drizzle-orm';

import { db } from '../src/db/client';
import { trips } from '../src/db/schema';
import { resolvePlace } from '../src/lib/geocode';

/** Open-Meteo asks for no more than a few requests a second. */
const PAUSE_MS = 250;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const rows = await db
    .select({ id: trips.id, city: trips.city, country: trips.country })
    .from(trips)
    .where(isNull(trips.timezone));

  if (rows.length === 0) {
    console.log('Nothing to backfill. Every trip already has a timezone.');
    return;
  }

  console.log(`Backfilling ${rows.length} trip(s).`);

  let resolved = 0;
  let failed = 0;

  for (const trip of rows) {
    const place = await resolvePlace(trip.city, trip.country);

    if (!place) {
      // Left null on purpose, so the next run tries again. Writing a guessed
      // zone would be worse than having none: nothing downstream could tell
      // the guess apart from a real answer.
      console.warn(`  no match for ${trip.city}, ${trip.country} (${trip.id})`);
      failed++;
      await sleep(PAUSE_MS);
      continue;
    }

    await db
      .update(trips)
      .set({
        timezone: place.timezone,
        latitude: place.latitude,
        longitude: place.longitude,
      })
      .where(eq(trips.id, trip.id));

    console.log(`  ${trip.city}, ${trip.country} -> ${place.timezone}`);
    resolved++;
    await sleep(PAUSE_MS);
  }

  console.log(`Done. ${resolved} resolved, ${failed} left for the next run.`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
