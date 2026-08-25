import { and, asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { type PlanPick, tripItems, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, serverError } from '@/lib/http';
import { newId } from '@/lib/ids';
import { withCache } from '@/lib/placeCache';
import {
  type PlaceCandidate,
  type PlaceCategory,
  type PlacesProvider,
  getPlacesProvider,
} from '@/lib/places';
import { type ArrangedItemBlock, type ModelBlock, arrangeRequestSchema } from '@/lib/planBlocks';
import { admitPlace, createPlaceLedger, verifyPlace } from '@/lib/planGate';
import { ARRANGE_TOOLS, buildArrangeSystemPrompt, buildArrangeUserMessage } from '@/lib/planPrompt';
import { ndjson, noteStream } from '@/lib/planResponse';
import { type Review, type Write, planStream } from '@/lib/planRun';
import { activeSessionById, savePicks } from '@/lib/planSession';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Shorter than suggest: no searching, a handful of picks, one pass. */
export const maxDuration = 180;

/**
 * Phase two: put the picks and the day's booked items into one timeline.
 *
 * Same conventions as suggest. Everything that can produce a status code is
 * settled before the stream opens, and everything after it is a note block
 * inside a 200.
 *
 * Two things are the server's and not the model's, and both are for the same
 * reason: an anchor the model could move is not an anchor.
 *
 * 1. The booked items are echoed back by the server, at their own times,
 *    after the model has finished. The model is told about them and told to
 *    plan around them, and then is simply not given a way to emit one.
 * 2. The travel legs between consecutive rows are measured through the
 *    provider here, not written by the model. "18 minutes by train" is a fact
 *    about two coordinates, and a model that guessed it would be guessing in
 *    the one place the traveller would believe it.
 */
export async function POST(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  let body;
  try {
    body = arrangeRequestSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  try {
    const userId = ownerId(request);
    const trip = await db.query.trips.findFirst({
      where: and(eq(trips.id, body.tripId), eq(trips.userId, userId)),
      columns: {
        id: true,
        city: true,
        country: true,
        startDate: true,
        endDate: true,
        taste: true,
      },
    });
    if (!trip) return notFound('Trip');

    const session = await activeSessionById(body.sessionId, trip.id, trip);
    if (!session) return notFound('Plan session');
    if (session.date !== body.date) {
      return badRequest(new Error('session belongs to a different day'));
    }

    // A pick has to be a card this server dealt in this session. That is the
    // first half of the gate for a phase that does no searching: the request
    // body cannot introduce a placeId, it can only choose among ids the
    // suggest phase already verified and wrote down.
    const dealt = new Map(session.cards.map((card) => [card.placeId, card]));
    const unknown = body.placeIds.filter((placeId) => !dealt.has(placeId));
    if (unknown.length > 0) {
      return badRequest(new Error('placeIds must come from this session'));
    }

    const provider = withCache(getPlacesProvider());
    const destination = `${trip.city}, ${trip.country}`;
    const ledger = createPlaceLedger(provider, destination);

    // The second half: every pick is looked up through the provider again and
    // admitted from that answer, so the ledger's trust set is built from a
    // call this server made rather than from a stored row. A pick the provider
    // no longer knows is dropped here and never reaches the model.
    const picks: PlaceCandidate[] = [];
    for (const placeId of body.placeIds) {
      const detail = await provider.placeDetail(placeId);
      if (!detail) continue;
      const candidate = toCandidate(detail);
      admitPlace(ledger, candidate);
      picks.push(candidate);
    }

    if (picks.length === 0) {
      return ndjson(noteStream("Can't verify those places right now. Try again later."));
    }

    // Stored now rather than on confirm, so closing the app between arranging
    // and confirming still leaves a resume card with the right thumbnails.
    const stored: PlanPick[] = picks.map((pick) => ({
      placeId: pick.placeId,
      name: pick.name,
      photoRef: pick.photoRef,
    }));
    try {
      await savePicks(session.id, stored);
    } catch (error) {
      console.error('[drift-api] picks write failed', error);
    }

    const existing = await db.query.tripItems.findMany({
      where: and(eq(tripItems.tripId, trip.id), eq(tripItems.date, body.date)),
      orderBy: [asc(tripItems.time)],
      columns: {
        id: true,
        date: true,
        time: true,
        type: true,
        title: true,
        subtitle: true,
        meta: true,
        placeId: true,
      },
    });

    const picked = new Set(picks.map((pick) => pick.placeId));
    const placed = new Set<string>();

    const review = async (block: ModelBlock): Promise<Review> => {
      if (block.t !== 'arrangedItem') return { ok: true, block };

      if (block.placeId === null) {
        return {
          ok: false,
          reason: 'Every row needs the placeId of one of the picks. The booked items are added by the server.',
        };
      }
      if (!picked.has(block.placeId)) {
        return { ok: false, reason: `${block.placeId} was not picked, so it has no place in this day.` };
      }
      if (placed.has(block.placeId)) {
        return { ok: false, reason: `${block.name} is already in the day once. One row per pick.` };
      }

      const verdict = await verifyPlace(ledger, block.placeId, body.date);
      if (!verdict.ok) return { ok: false, reason: verdict.reason };

      placed.add(block.placeId);
      // The address is the provider's, because it is what the Maps handoff
      // opens and what lands in meta.address on the written item.
      return {
        ok: true,
        block: {
          ...block,
          name: verdict.candidate.name || block.name,
          address: block.address ?? verdict.candidate.address,
          photoRef: verdict.candidate.photoRef,
        },
      };
    };

    const finish = async (
      result: { forwarded: ModelBlock[]; summaryText: string | null },
      write: Write
    ): Promise<void> => {
      const suggested = result.forwarded.filter(
        (block): block is ArrangedItemBlock => block.t === 'arrangedItem'
      );

      // An existing item with no time cannot anchor anything and has no place
      // in a timeline sorted by time, so it is left where it already is: on
      // the day, drawn by the trip page. The model was still told about it.
      const echoes: ArrangedItemBlock[] = existing
        .filter((item) => item.time !== '')
        .map((item) => ({
          t: 'arrangedItem' as const,
          id: newId('ai'),
          placeId: null,
          existingItemId: item.id,
          name: item.title,
          time: item.time,
          itemType: item.type,
          subtitle: item.subtitle,
          ...(item.meta?.address ? { address: item.meta.address } : {}),
        }));

      const rows = [...echoes, ...suggested].sort((a, b) => a.time.localeCompare(b.time));

      // The travel leg needs a provider id at both ends. A suggested row
      // carries one on the block; a booked item may carry one in the column
      // even though it echoes back with placeId null, so the lookup reads the
      // item row rather than the block. No id at either end means no leg, and
      // no leg means no connector, which is the honest thing to draw.
      const idOf = new Map(existing.map((item) => [item.id, item.placeId]));
      const provided = rows.map((row) =>
        row.placeId ?? (row.existingItemId ? idOf.get(row.existingItemId) ?? null : null)
      );

      for (let index = 0; index < rows.length; index++) {
        const row = rows[index];
        if (!row) continue;
        const from = provided[index];
        const to = provided[index + 1];
        const leg = from && to ? await travelLeg(provider, from, to) : null;
        write(leg ? { ...row, travelToNext: leg } : row);
      }

      write({
        t: 'summary',
        id: newId('sb'),
        text: result.summaryText ?? `${rows.length} stops on this day.`,
        total: rows.length,
      });
    };

    return ndjson(
      planStream({
        userId,
        tripId: trip.id,
        sessionId: session.id,
        ledger,
        prelude: [{ t: 'session', id: newId('sn'), sessionId: session.id, ask: session.ask }],
        spec: {
          phase: 'arrange',
          system: buildArrangeSystemPrompt(),
          user: buildArrangeUserMessage({
            trip: {
              city: trip.city,
              country: trip.country,
              startDate: trip.startDate,
              endDate: trip.endDate,
            },
            date: body.date,
            taste: trip.taste,
            ask: session.ask,
            items: existing.map((item) => ({
              date: item.date,
              time: item.time,
              type: item.type,
              title: item.title,
              subtitle: item.subtitle,
              meta: item.meta ?? null,
            })),
            picks: picks.map((pick) => ({
              placeId: pick.placeId,
              name: pick.name,
              area: pick.area,
              category: pick.category,
              hours: pick.hours,
            })),
            lockedOrder: body.lockedOrder ?? false,
          }),
          tools: ARRANGE_TOOLS,
          review,
          // Held, because a timeline has to arrive in time order and the
          // server still has the booked items to merge in and the travel legs
          // to measure. A row the client had already drawn could not then be
          // put in its right place.
          hold: true,
          finish,
          emptyNote: 'Could not arrange this day. Try again in a moment.',
        },
      })
    );
  } catch (error) {
    return serverError(error);
  }
}

/** A provider detail answer as a candidate, so the ledger can hold it. */
function toCandidate(detail: {
  placeId: string;
  name: string;
  category: string;
  area: string;
  address: string | null;
  hours: string | null;
  priceLevel: number | null;
  rating: number | null;
  ratingCount: number | null;
  photoRef: string | null;
}): PlaceCandidate {
  return {
    placeId: detail.placeId,
    name: detail.name,
    address: detail.address ?? '',
    // No day table: a pick arrives as a bare id from a stored session, so the
    // gate falls through to the provider and re-checks it properly.
    hoursByDay: [],
    latitude: null,
    longitude: null,
    category: detail.category as PlaceCategory,
    area: detail.area,
    rating: detail.rating,
    ratingCount: detail.ratingCount,
    priceLevel: detail.priceLevel,
    hours: detail.hours,
    photoRef: detail.photoRef,
  };
}

/** How long the walk to the next stop is, and whether walking is still sane. */
const WALKABLE_MINUTES = 25;

/**
 * The leg between two consecutive rows, or null when nothing is known.
 *
 * Walking first, because a day that can be walked should read as one. Past
 * half an hour on foot the answer is transit, which is what a traveller would
 * actually do, and if the provider knows neither the row simply has no
 * connector under it.
 */
async function travelLeg(
  provider: PlacesProvider,
  from: string,
  to: string
): Promise<{ minutes: number; mode: 'walk' | 'transit' } | null> {
  const walk = await provider.travelTime(from, to, 'walk');
  if (walk !== null && walk <= WALKABLE_MINUTES) return { minutes: walk, mode: 'walk' };

  const transit = await provider.travelTime(from, to, 'transit');
  if (transit !== null) return { minutes: transit, mode: 'transit' };
  if (walk !== null) return { minutes: walk, mode: 'walk' };
  return null;
}
