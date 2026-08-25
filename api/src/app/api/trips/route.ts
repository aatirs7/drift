import { asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { trips, users } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, ok, serverError } from '@/lib/http';
import { resolvePlace } from '@/lib/geocode';
import { newId } from '@/lib/ids';
import { withPlanSessions } from '@/lib/planSession';
import { withPlanSupport } from '@/lib/planSupport';
import { findHeroPhoto } from '@/lib/unsplash';
import { createTripSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Every trip for the owner, with its items and documents, oldest start first. */
export async function GET(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  try {
    const rows = await db.query.trips.findMany({
      where: eq(trips.userId, ownerId(request)),
      orderBy: [asc(trips.startDate)],
      with: {
        items: true,
        documents: true,
      },
    });
    // The client gates the planner's entry points on this, and draws the
    // resume card from the active sessions, so both have to arrive with the
    // trip rather than after a second request. A control that appears and then
    // disappears is worse than one that never appeared.
    return ok({ trips: await withPlanSessions(await withPlanSupport(rows)) });
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  let body;
  try {
    body = createTripSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  try {
    const userId = ownerId(request);
    // The owner row is created lazily so a fresh database needs no seeding.
    await db.insert(users).values({ id: userId }).onConflictDoNothing();

    // A caller supplied URL wins and is marked custom, so the Unsplash fetch
    // never overwrites a photo the user chose.
    const custom = body.heroImageUrl;

    // Both lookups hit unrelated services and neither can fail the request, so
    // they run together rather than one after the other. This is the only
    // moment a trip's timezone and coordinate are ever resolved.
    const [photo, place] = await Promise.all([
      custom ? Promise.resolve(null) : findHeroPhoto(body.city, body.country),
      resolvePlace(body.city, body.country),
    ]);

    const [row] = await db
      .insert(trips)
      .values({
        id: newId('trip'),
        userId,
        city: body.city,
        country: body.country,
        startDate: body.startDate,
        endDate: body.endDate,
        // Empty is stored as null rather than as an empty string, so "has a
        // taste" is one question everywhere instead of two.
        taste: body.taste?.trim() || null,
        timezone: place?.timezone ?? null,
        latitude: place?.latitude ?? null,
        longitude: place?.longitude ?? null,
        heroImageUrl: custom ?? photo?.imageUrl ?? null,
        heroPhotoId: photo?.photoId ?? null,
        heroAuthorName: photo?.authorName ?? null,
        heroAuthorUrl: photo?.authorUrl ?? null,
        heroIsCustom: custom ? 1 : 0,
      })
      .returning();

    // .returning() is typed as possibly empty even though an insert that did
    // not throw always produced a row.
    if (!row) return serverError(new Error('insert returned no row'));
    const created = { ...row, items: [], documents: [] };
    // A trip made a moment ago has no sessions, and asking anyway is what
    // keeps the created payload the same shape as every other one.
    const [withSupport] = await withPlanSessions(await withPlanSupport([created]));
    return ok({ trip: withSupport }, 201);
  } catch (error) {
    return serverError(error);
  }
}
