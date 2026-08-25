import { and, asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { tripItems, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, serverError } from '@/lib/http';
import { newId } from '@/lib/ids';
import { withCache } from '@/lib/placeCache';
import { getPlacesProvider } from '@/lib/places';
import { LEGACY_SCHEMA_VERSION, planRequestSchema, planStream } from '@/lib/legacy/planV2';
import { createPlaceLedger } from '@/lib/planGate';
import { claimPlanSession } from '@/lib/planQuota';
import { addDays } from '@/lib/weather';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Seconds. A trip plan is one long model conversation plus 15 to 30 place
 * lookups, and the model is thinking between them, so this is minutes rather
 * than the default seconds. The MAX_TURNS cap in planRun.ts is the real
 * ceiling on cost; this is the ceiling on patience.
 */
export const maxDuration = 300;

/**
 * The planner, v2, retired.
 *
 * v3 replaced this with /api/plan/suggest and /api/plan/arrange. It is still
 * here, and still works, only because a shipped build is still calling it.
 * Everything it needs lives in lib/legacy/planV2.ts, and the two go away
 * together the day the client stops.
 *
 * Everything that can produce a status code happens before the stream opens,
 * because the status is fixed the moment the first byte is written. Auth, body
 * validation, ownership and the trip date range are all settled up front and
 * answered with the ordinary JSON helpers. After that the response is a 200
 * carrying NDJSON, and every remaining failure is a note block inside it.
 *
 * NDJSON rather than server sent events because the client renders whole
 * blocks, not tokens: a line is a block, and a partial line is nothing. The
 * nosniff header is there because a browser that guessed at this content type
 * would be guessing about something a user's session produced.
 */
export async function POST(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  let body;
  try {
    body = planRequestSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  try {
    const trip = await db.query.trips.findFirst({
      where: and(eq(trips.id, body.tripId), eq(trips.userId, ownerId(request))),
      columns: { id: true, city: true, country: true, startDate: true, endDate: true },
    });
    if (!trip) return notFound('Trip');

    const items = await db.query.tripItems.findMany({
      where: eq(tripItems.tripId, trip.id),
      orderBy: [asc(tripItems.date), asc(tripItems.time)],
      columns: { date: true, time: true, type: true, title: true, subtitle: true, meta: true },
    });

    const dates = plannableDates(body.scope, trip, items);
    if (dates === null) return badRequest(new Error('date falls outside the trip range'));

    // The quota is claimed before the stream opens, but a refusal is not an
    // error: it is a friendly line in the sheet, so it streams like anything
    // else. A user who has planned ten times today has not done anything wrong.
    const quota = await claimPlanSession(ownerId(request));
    if (!quota.allowed) {
      return ndjson(
        noteStream(`That is ${quota.limit} planning sessions today. More tomorrow.`)
      );
    }

    if (dates.length === 0) {
      return ndjson(noteStream('Every day already has something on it. Nothing left to plan.'));
    }

    const destination = `${trip.city}, ${trip.country}`;
    const ledger = createPlaceLedger(withCache(getPlacesProvider()), destination);

    return ndjson(
      planStream({
        userId: ownerId(request),
        tripId: trip.id,
        trip: {
          city: trip.city,
          country: trip.country,
          startDate: trip.startDate,
          endDate: trip.endDate,
        },
        dates,
        items: items.map((item) => ({
          date: item.date,
          time: item.time,
          type: item.type,
          title: item.title,
          subtitle: item.subtitle,
          meta: item.meta ?? null,
        })),
        answers: body.answers,
        historyCount: body.history?.length ?? 0,
        ledger,
      })
    );
  } catch (error) {
    return serverError(error);
  }
}

/**
 * The days this request should plan, or null when the scope is out of range.
 *
 * A trip scope fills only the days that currently have nothing on them, which
 * is the promise the header menu entry makes: planning a trip never touches a
 * day the traveller has already built.
 */
function plannableDates(
  scope: { kind: 'day'; date: string } | { kind: 'trip' },
  trip: { startDate: string; endDate: string },
  items: Array<{ date: string }>
): string[] | null {
  if (scope.kind === 'day') {
    if (scope.date < trip.startDate || scope.date > trip.endDate) return null;
    return [scope.date];
  }

  const taken = new Set(items.map((item) => item.date));
  const dates: string[] = [];
  for (let date = trip.startDate; date <= trip.endDate; date = addDays(date, 1)) {
    if (!taken.has(date)) dates.push(date);
  }
  return dates;
}

/** A stream that is only a header and one note. Used for the friendly refusals. */
function noteStream(text: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(`${JSON.stringify({ t: 'header', version: LEGACY_SCHEMA_VERSION })}\n`)
      );
      controller.enqueue(
        encoder.encode(`${JSON.stringify({ t: 'note', id: newId('nb'), text })}\n`)
      );
      controller.close();
    },
  });
}

/** The raw response. Not NextResponse.json: the body is a stream of lines. */
function ndjson(stream: ReadableStream<Uint8Array>): Response {
  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
