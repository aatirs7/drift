import { and, asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { tripItems, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { newId } from '@/lib/ids';
import { createItemSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

async function ownsTrip(tripId: string, owner: string): Promise<boolean> {
  const row = await db.query.trips.findFirst({
    where: and(eq(trips.id, tripId), eq(trips.userId, owner)),
    columns: { id: true },
  });
  return Boolean(row);
}

export async function GET(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  try {
    if (!(await ownsTrip(id, ownerId(request)))) return notFound('Trip');
    const rows = await db.query.tripItems.findMany({
      where: eq(tripItems.tripId, id),
      orderBy: [asc(tripItems.date), asc(tripItems.time), asc(tripItems.sortOrder)],
    });
    return ok({ items: rows });
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  let body;
  try {
    body = createItemSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  try {
    const trip = await db.query.trips.findFirst({
      where: and(eq(trips.id, id), eq(trips.userId, ownerId(request))),
      columns: { id: true, startDate: true, endDate: true },
    });
    if (!trip) return notFound('Trip');

    if (body.date < trip.startDate || body.date > trip.endDate) {
      return badRequest(new Error('date falls outside the trip range'));
    }

    const [row] = await db
      .insert(tripItems)
      .values({
        id: newId('item'),
        tripId: id,
        date: body.date,
        time: body.time,
        type: body.type,
        title: body.title,
        subtitle: body.subtitle ?? '',
        sortOrder: body.sortOrder ?? 0,
        meta: body.meta ?? null,
        placeId: body.placeId ?? null,
        source: body.source ?? 'manual',
      })
      .returning();

    return ok({ item: row }, 201);
  } catch (error) {
    return serverError(error);
  }
}
