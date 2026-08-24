import { asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { trips, users } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, ok, serverError } from '@/lib/http';
import { newId } from '@/lib/ids';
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
      where: eq(trips.userId, ownerId()),
      orderBy: [asc(trips.startDate)],
      with: {
        items: true,
        documents: true,
      },
    });
    return ok({ trips: rows });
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
    const userId = ownerId();
    // The owner row is created lazily so a fresh database needs no seeding.
    await db.insert(users).values({ id: userId }).onConflictDoNothing();

    // A caller supplied URL wins and is marked custom, so the Unsplash fetch
    // never overwrites a photo the user chose.
    const custom = body.heroImageUrl;
    const photo = custom ? null : await findHeroPhoto(body.city, body.country);

    const [row] = await db
      .insert(trips)
      .values({
        id: newId('trip'),
        userId,
        city: body.city,
        country: body.country,
        startDate: body.startDate,
        endDate: body.endDate,
        heroImageUrl: custom ?? photo?.imageUrl ?? null,
        heroPhotoId: photo?.photoId ?? null,
        heroAuthorName: photo?.authorName ?? null,
        heroAuthorUrl: photo?.authorUrl ?? null,
        heroIsCustom: custom ? 1 : 0,
      })
      .returning();

    return ok({ trip: { ...row, items: [], documents: [] } }, 201);
  } catch (error) {
    return serverError(error);
  }
}
