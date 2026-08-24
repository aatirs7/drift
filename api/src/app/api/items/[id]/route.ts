import { and, eq, inArray } from 'drizzle-orm';

import { db } from '@/db/client';
import { tripItems, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { offendingTransitField, updateItemSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** Scopes an item to the owner by way of its parent trip. */
function ownedItem(id: string, owner: string) {
  const ownedTripIds = db
    .select({ id: trips.id })
    .from(trips)
    .where(eq(trips.userId, owner));
  return and(eq(tripItems.id, id), inArray(tripItems.tripId, ownedTripIds));
}

export async function PATCH(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  let body;
  try {
    body = updateItemSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  try {
    const existing = await db.query.tripItems.findFirst({
      where: ownedItem(id, ownerId(request)),
      with: { trip: { columns: { startDate: true, endDate: true } } },
    });
    if (!existing) return notFound('Item');

    if (body.date && (body.date < existing.trip.startDate || body.date > existing.trip.endDate)) {
      return badRequest(new Error('date falls outside the trip range'));
    }

    // Meta may arrive without a type, in which case the type to check against
    // is the one already stored. Changing a flight to a hotel and leaving its
    // flight number behind is the case this catches.
    const type = body.type ?? existing.type;
    const offending = offendingTransitField(type, body.meta);
    if (offending) {
      return badRequest(new Error(`${offending} belongs to a flight or a train, not a ${type}`));
    }

    const [row] = await db.update(tripItems).set(body).where(ownedItem(id, ownerId(request))).returning();
    return ok({ item: row });
  } catch (error) {
    return serverError(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  try {
    const [row] = await db.delete(tripItems).where(ownedItem(id, ownerId(request))).returning({ id: tripItems.id });
    if (!row) return notFound('Item');
    return ok({ deleted: row.id });
  } catch (error) {
    return serverError(error);
  }
}
