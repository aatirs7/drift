import { and, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { patchSessionSchema } from '@/lib/planBlocks';
import {
  activeSessionById,
  activeSessionForDay,
  savePicks,
  setSessionStatus,
  toSummary,
} from '@/lib/planSession';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The session itself, read and ended.
 *
 * Neither verb calls the model, which is the whole point of the table: a
 * resume is a database read, and discarding a plan is one write. The cards and
 * the picks come back with the session, so the client redraws the feed it had
 * without paying for it again.
 *
 * Expiry runs here, on read, in the loaders. There is no cron in this project
 * in any phase, and a cron would be the wrong shape anyway: a stale session
 * harms nobody sitting in a table, only when it is offered as a resume, and
 * that is exactly this request. See planSessionAge.ts.
 */
export async function GET(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const url = new URL(request.url);
  const tripId = url.searchParams.get('tripId');
  const date = url.searchParams.get('date');
  if (!tripId || !date) return badRequest(new Error('tripId and date are required'));

  try {
    const trip = await tripFor(tripId, ownerId(request));
    if (!trip) return notFound('Trip');

    const session = await activeSessionForDay(trip.id, date, trip);
    // Null rather than a 404. "No plan in progress for this day" is the
    // ordinary answer to this question, not a missing resource.
    return ok({ session: session ? { ...toSummary(session), cards: session.cards } : null });
  } catch (error) {
    return serverError(error);
  }
}

/**
 * Ends a session, or records what the traveller has picked.
 *
 * 'abandoned' is Discard plan: the day goes back to its empty state and
 * nothing was ever written to the itinerary. 'completed' is Add day to trip,
 * sent once the items are written, because from then on the items are the
 * record and the resume card would be offering a plan that already happened.
 *
 * Both are ordinary JSON, not a stream. Nothing here talks to the model.
 */
export async function PATCH(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  let body;
  try {
    body = patchSessionSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  const url = new URL(request.url);
  const tripId = url.searchParams.get('tripId');
  if (!tripId) return badRequest(new Error('tripId is required'));

  try {
    const trip = await tripFor(tripId, ownerId(request));
    if (!trip) return notFound('Trip');

    const session = await activeSessionById(body.sessionId, trip.id, trip);
    if (!session) return notFound('Plan session');

    if (body.placeIds) {
      // Only ids this session dealt, and carrying the name and photo the card
      // already had, so the resume card draws without another provider call.
      const dealt = new Map(session.cards.map((card) => [card.placeId, card]));
      const picks = body.placeIds
        .map((placeId) => dealt.get(placeId))
        .filter((card) => card !== undefined)
        .map((card) => ({ placeId: card.placeId, name: card.name, photoRef: card.photoRef }));
      await savePicks(session.id, picks);
    }

    if (body.status) await setSessionStatus(session.id, body.status);

    return ok({ id: session.id, status: body.status ?? session.status });
  } catch (error) {
    return serverError(error);
  }
}

/** The trip, owned, with the one column expiry needs. */
async function tripFor(tripId: string, userId: string) {
  const trip = await db.query.trips.findFirst({
    where: and(eq(trips.id, tripId), eq(trips.userId, userId)),
    columns: { id: true, endDate: true },
  });
  return trip ?? null;
}
