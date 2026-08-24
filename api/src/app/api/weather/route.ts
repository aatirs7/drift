import { and, eq, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import { tripWeather, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { newId } from '@/lib/ids';
import { FORECAST_DAYS, addDays, fetchForecast, todayIn } from '@/lib/weather';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** How long a cached forecast is good for. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * Forecast for a trip's days that fall inside the next 10 days.
 *
 * Cached per trip in Postgres for six hours. The client never calls Open-Meteo
 * itself, which keeps one shared cache instead of one per device.
 *
 * Every failure path returns an empty list, never an error. Weather is allowed
 * to be absent and is never allowed to break a screen: days outside the
 * window, a trip with no coordinate, and an unreachable provider are all just
 * "no weather".
 */
export async function GET(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const tripId = new URL(request.url).searchParams.get('tripId')?.trim();
  if (!tripId) return badRequest(new Error('tripId is required'));

  try {
    const trip = await db.query.trips.findFirst({
      where: and(eq(trips.id, tripId), eq(trips.userId, ownerId(request))),
      columns: {
        id: true,
        startDate: true,
        endDate: true,
        latitude: true,
        longitude: true,
        timezone: true,
      },
    });
    if (!trip) return notFound('Trip');

    // A trip created before the geocode landed, or one whose geocode failed.
    if (trip.latitude === null || trip.longitude === null) return ok({ days: [] });

    // The trip's days intersected with the forecast window. A trip four months
    // out has no overlap and is answered without touching the provider.
    const today = todayIn(trip.timezone);
    const from = trip.startDate > today ? trip.startDate : today;
    const to =
      trip.endDate < addDays(today, FORECAST_DAYS) ? trip.endDate : addDays(today, FORECAST_DAYS);
    if (from > to) return ok({ days: [] });

    const cached = await db.query.tripWeather.findMany({
      where: eq(tripWeather.tripId, trip.id),
    });

    const cutoff = Date.now() - MAX_AGE_MS;
    const fresh = cached.filter(
      (row) => row.fetchedAt.getTime() > cutoff && row.date >= from && row.date <= to
    );

    // Refetch only when the cache does not already cover every day in the
    // window. One missing day means the range moved, so the whole range is
    // refetched rather than stitched.
    const wanted = new Set<string>();
    for (let date = from; date <= to; date = addDays(date, 1)) wanted.add(date);
    const covered = fresh.filter((row) => wanted.has(row.date));

    if (covered.length === wanted.size) {
      return ok({ days: days(covered) });
    }

    const forecast = await fetchForecast(
      trip.latitude,
      trip.longitude,
      trip.timezone,
      from,
      to
    );
    if (forecast.length === 0) {
      // Upstream is down. Stale cached days beat nothing, and an empty list
      // beats an error.
      return ok({ days: days(covered) });
    }

    await db
      .insert(tripWeather)
      .values(
        forecast.map((day) => ({
          id: newId('wx'),
          tripId: trip.id,
          date: day.date,
          tempC: day.tempC,
          code: day.code,
          fetchedAt: new Date(),
        }))
      )
      .onConflictDoUpdate({
        target: [tripWeather.tripId, tripWeather.date],
        // Replaced in place, so the cache stays one row per trip per day
        // rather than growing a new row every six hours.
        set: {
          tempC: sql`excluded.temp_c`,
          code: sql`excluded.code`,
          fetchedAt: new Date(),
        },
      });

    return ok({ days: forecast });
  } catch (error) {
    return serverError(error);
  }
}

/** Sorted, and stripped to the three fields the client uses. */
function days(rows: Array<{ date: string; tempC: number; code: number }>) {
  return rows
    .map((row) => ({ date: row.date, tempC: row.tempC, code: row.code }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
