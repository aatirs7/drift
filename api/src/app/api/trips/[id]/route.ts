import { and, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { findHeroPhoto } from '@/lib/unsplash';
import { updateTripSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

function owned(id: string) {
  return and(eq(trips.id, id), eq(trips.userId, ownerId()));
}

export async function GET(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  try {
    const row = await db.query.trips.findFirst({
      where: owned(id),
      with: { items: true, documents: true },
    });
    if (!row) return notFound('Trip');
    return ok({ trip: row });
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
    const existing = await db.query.trips.findFirst({ where: owned(id) });
    if (!existing) return notFound('Trip');

    const patch: Partial<typeof trips.$inferInsert> = {};
    if (body.city !== undefined) patch.city = body.city;
    if (body.country !== undefined) patch.country = body.country;
    if (body.startDate !== undefined) patch.startDate = body.startDate;
    if (body.endDate !== undefined) patch.endDate = body.endDate;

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

    const [row] = await db.update(trips).set(patch).where(owned(id)).returning();
    return ok({ trip: row });
  } catch (error) {
    return serverError(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  try {
    // Items and documents go with it via onDelete cascade.
    const [row] = await db.delete(trips).where(owned(id)).returning({ id: trips.id });
    if (!row) return notFound('Trip');
    return ok({ deleted: row.id });
  } catch (error) {
    return serverError(error);
  }
}
