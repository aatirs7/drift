import { del } from '@vercel/blob';
import { and, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { documents, tripWeather, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { resolvePlace } from '@/lib/geocode';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { withPlanSessions } from '@/lib/planSession';
import { withPlanSupport } from '@/lib/planSupport';
import { findHeroPhoto } from '@/lib/unsplash';
import { updateTripSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

function owned(id: string, owner: string) {
  return and(eq(trips.id, id), eq(trips.userId, owner));
}

export async function GET(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  try {
    const row = await db.query.trips.findFirst({
      where: owned(id, ownerId(request)),
      with: { items: true, documents: true },
    });
    if (!row) return notFound('Trip');
    const [withSupport] = await withPlanSessions(await withPlanSupport([row]));
    return ok({ trip: withSupport });
  } catch (error) {
    return serverError(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  let body;
  try {
    body = updateTripSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  try {
    const existing = await db.query.trips.findFirst({ where: owned(id, ownerId(request)) });
    if (!existing) return notFound('Trip');

    const patch: Partial<typeof trips.$inferInsert> = {};
    if (body.city !== undefined) patch.city = body.city;
    if (body.country !== undefined) patch.country = body.country;
    if (body.startDate !== undefined) patch.startDate = body.startDate;
    if (body.endDate !== undefined) patch.endDate = body.endDate;
    // Null clears it, which is a real edit and not an omission. That is why
    // the check is against undefined rather than falsiness.
    if (body.taste !== undefined) patch.taste = body.taste;

    // Moving the destination invalidates both facts geocoded from it. Leaving
    // them would schedule a Tokyo trip's notifications on Lisbon time and show
    // it Lisbon's weather, which is worse than having neither.
    const moved =
      (body.city !== undefined && body.city !== existing.city) ||
      (body.country !== undefined && body.country !== existing.country);

    if (moved) {
      const place = await resolvePlace(
        patch.city ?? existing.city,
        patch.country ?? existing.country
      );
      patch.timezone = place?.timezone ?? null;
      patch.latitude = place?.latitude ?? null;
      patch.longitude = place?.longitude ?? null;
      // The cache is keyed by trip, not by coordinate, so it has to go too.
      await db.delete(tripWeather).where(eq(tripWeather.tripId, id));
    }

    if (body.heroImageUrl !== undefined) {
      if (body.heroImageUrl === null) {
        // Clearing a custom photo hands the slot back to the fetcher.
        const city = patch.city ?? existing.city;
        const country = patch.country ?? existing.country;
        const photo = await findHeroPhoto(city, country);
        patch.heroImageUrl = photo?.imageUrl ?? null;
        patch.heroPhotoId = photo?.photoId ?? null;
        patch.heroAuthorName = photo?.authorName ?? null;
        patch.heroAuthorUrl = photo?.authorUrl ?? null;
        patch.heroIsCustom = 0;
      } else {
        patch.heroImageUrl = body.heroImageUrl;
        patch.heroPhotoId = null;
        patch.heroAuthorName = null;
        patch.heroAuthorUrl = null;
        patch.heroIsCustom = 1;
      }
    }

    const start = patch.startDate ?? existing.startDate;
    const end = patch.endDate ?? existing.endDate;
    if (start > end) {
      return badRequest(new Error('endDate must not be before startDate'));
    }

    const [row] = await db.update(trips).set(patch).where(owned(id, ownerId(request))).returning();
    // The row was found above, so this is defensive rather than expected.
    if (!row) return notFound('Trip');
    const [withSupport] = await withPlanSessions(await withPlanSupport([row]));
    return ok({ trip: withSupport });
  } catch (error) {
    return serverError(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  try {
    // Read the attachments before the cascade removes the rows that point at
    // them. After the delete there is nothing left to say which blobs were
    // this trip's, and they would sit in the store forever.
    const attached = await db.query.documents.findMany({
      where: eq(documents.tripId, id),
      columns: { fileUrl: true },
    });

    // Items, documents and cached weather go with it via onDelete cascade.
    const [row] = await db.delete(trips).where(owned(id, ownerId(request))).returning({ id: trips.id });
    if (!row) return notFound('Trip');

    const urls = attached.map((doc) => doc.fileUrl).filter((url): url is string => Boolean(url));
    if (urls.length > 0) {
      // Not awaited, for the same reason as a single document delete: a
      // leftover blob is cheaper than a trip the user cannot remove.
      void del(urls).catch((error: unknown) => {
        console.error('[drift-api] blob delete failed for trip', id, error);
      });
    }

    return ok({ deleted: row.id });
  } catch (error) {
    return serverError(error);
  }
}
