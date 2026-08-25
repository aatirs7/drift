import { and, asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { type PlanSessionCard, tripItems, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, serverError } from '@/lib/http';
import { newId } from '@/lib/ids';
import { withCache } from '@/lib/placeCache';
import { getPlacesProvider } from '@/lib/places';
import { type ModelBlock, suggestRequestSchema } from '@/lib/planBlocks';
import { admitPlace, createPlaceLedger, verifyPlace } from '@/lib/planGate';
import { CARDS_PER_HAND, SUGGEST_TOOLS, buildSuggestSystemPrompt, buildSuggestUserMessage } from '@/lib/planPrompt';
import { checkAllowance, isUnmetered } from '@/lib/planEntitlement';
import { claimPlanSession } from '@/lib/planQuota';
import { seededFor, wantsSights } from '@/lib/seeded';
import { ndjson, noteStream, replayStream } from '@/lib/planResponse';
import { type Review, type Write, planStream } from '@/lib/planRun';
import { activeSessionById, activeSessionForDay, saveDealtHand, startSession } from '@/lib/planSession';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Seconds. Dealing a hand is one model conversation plus 5 to 15 place
 * lookups, and the model is thinking between them, so this is minutes rather
 * than the default seconds. The MAX_TURNS cap in planRun.ts is the real
 * ceiling on cost; this is the ceiling on patience.
 */
export const maxDuration = 300;

/**
 * Phase one: deal a hand of verified places for one day.
 *
 * Everything that can produce a status code happens before the stream opens,
 * because the status is fixed the moment the first byte is written. Auth, body
 * validation, ownership and the trip date range are all settled up front and
 * answered with the ordinary JSON helpers. After that the response is a 200
 * carrying NDJSON, and every remaining failure is a note block inside it.
 *
 * The quota is claimed only when a session is created. Resuming a day and
 * re-asking within it are both free, because the ten a day limit exists to cap
 * what a user can spend by tapping, and a traveller who edits their ask twice
 * has not spent ten times more than one who got it right first time. The
 * expensive thing is the day, not the wording.
 */
export async function POST(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  let body;
  try {
    body = suggestRequestSchema.parse(await request.json());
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

    if (body.date < trip.startDate || body.date > trip.endDate) {
      return badRequest(new Error('date falls outside the trip range'));
    }

    // A named session wins over the day lookup, because the client that has an
    // id is resuming a specific plan and a mismatch there should not silently
    // become a different one.
    let session = body.sessionId
      ? await activeSessionById(body.sessionId, trip.id, trip)
      : await activeSessionForDay(trip.id, body.date, trip);

    if (session && session.date !== body.date) {
      return badRequest(new Error('session belongs to a different day'));
    }

    if (!session) {
      // Entitlement, the monthly cap and the global ceiling, all before a
      // session is claimed so a refusal never spends one. Each is a calm note
      // in the feed rather than a status code: nobody who reached a cap has
      // done anything wrong.
      const allowance = await checkAllowance(userId);
      if (!allowance.allowed) return ndjson(noteStream(allowance.note));

      // The daily counter is claimed for everyone it applies to. An unmetered
      // owner skips the claim rather than being refused by it, so the number
      // it holds keeps meaning what it says.
      if (!isUnmetered(userId)) {
        const quota = await claimPlanSession(userId);
        if (!quota.allowed) {
          return ndjson(
            noteStream(`That is ${quota.limit} planning sessions today. More tomorrow.`)
          );
        }
      }
      session = await startSession({
        userId,
        tripId: trip.id,
        date: body.date,
        ask: body.ask?.trim() ?? trip.taste?.trim() ?? '',
      });
    }

    // startSession returns null only if the row vanished between the insert
    // losing its race and the reread, which means someone abandoned the
    // session in the same instant. Treated as a failure to start, not a crash.
    if (!session) {
      return ndjson(noteStream('Could not start planning this day. Try again.'));
    }

    // Explicit ask, then whatever this session was already asking, then the
    // trip's taste. The last fallback is a plain day rather than an empty
    // prompt, because a traveller who skipped both questions still tapped
    // "Plan this day" and meant something by it.
    const ask =
      body.ask?.trim() ||
      session.ask.trim() ||
      trip.taste?.trim() ||
      `A good day in ${trip.city}.`;

    /*
      Resuming replays the stored hand and calls no model at all.

      A resume is an explicit `sessionId` with no new `ask`; re-asking is the
      same call with one. Nothing here claims quota, because the session
      already claimed it when it started, which is what makes "resume is free"
      true rather than merely cheap.
    */
    if (body.sessionId && !body.ask?.trim() && session.cards.length > 0) {
      return ndjson(replayStream({ sessionId: session.id, ask, cards: session.cards }));
    }

    const items = await db.query.tripItems.findMany({
      where: and(eq(tripItems.tripId, trip.id), eq(tripItems.date, body.date)),
      orderBy: [asc(tripItems.time)],
      columns: { date: true, time: true, type: true, title: true, subtitle: true, meta: true },
    });

    const destination = `${trip.city}, ${trip.country}`;
    const ledger = createPlaceLedger(withCache(getPlacesProvider()), destination);

    /*
      The landmarks this city was seeded with, admitted before the model runs.

      They are ours rather than the provider's: Wikidata facts and Commons
      photographs, stored under licences that allow it. Admitting them up front
      means a sight is already vouched for, so an ask about the famous half of
      a city can be answered without a single search, instantly and at no cost
      per request.

      Only for asks that a landmark table can actually answer. Someone looking
      for dinner is not helped by a cathedral, and putting thirty monuments in
      front of the model would only crowd out the searches it should be making.
    */
    const seeded = wantsSights(ask) ? await seededFor(destination) : [];
    for (const landmark of seeded) admitPlace(ledger, landmark);
    const sessionId = session.id;

    // One card per place, capped, and only places the gate vouches for. The
    // deduplication is here rather than in the gate because two cards for one
    // venue is a hand that reads badly, not a verification failure.
    const dealt = new Set<string>();

    const review = async (block: ModelBlock): Promise<Review> => {
      if (block.t !== 'suggestionCard') return { ok: true, block };

      if (dealt.size >= CARDS_PER_HAND.max) {
        return { ok: false, reason: `That is already ${CARDS_PER_HAND.max} cards. Stop and send the summary.` };
      }
      if (dealt.has(block.placeId)) {
        return { ok: false, reason: `${block.name} is already in this hand. Suggest somewhere else.` };
      }

      const verdict = await verifyPlace(ledger, block.placeId, body.date);
      if (!verdict.ok) return { ok: false, reason: verdict.reason };

      dealt.add(block.placeId);
      // The area and the name come from the provider when the model left them
      // thin, for the same reason the address did in v2: the provider's copy
      // of a fact about a place beats the model's memory of it.
      return {
        ok: true,
        block: {
          ...block,
          name: verdict.candidate.name || block.name,
          area: block.area || verdict.candidate.area,
          photoRef: verdict.candidate.photoRef,
        },
      };
    };

    const finish = async (
      result: { forwarded: ModelBlock[]; summaryText: string | null },
      write: Write
    ): Promise<void> => {
      const cards: PlanSessionCard[] = result.forwarded
        .filter((block) => block.t === 'suggestionCard')
        .map((block) => ({
          id: block.id,
          placeId: block.placeId,
          name: block.name,
          description: block.description,
          area: block.area,
          opensAt: block.opensAt,
          // Absent and null mean the same thing to everything downstream, so
          // the stored hand keeps one of them. The model never sends this
          // field at all; the gate fills it from the verified candidate, and
          // the stub has no photos to give.
          photoRef: block.photoRef ?? null,
        }));

      // Stored before the summary is written, so a client that reconnects the
      // instant the stream ends finds the hand already there.
      try {
        await saveDealtHand(sessionId, ask, cards);
      } catch (error) {
        // A hand that could not be stored is still a hand. The user loses the
        // free resume, not the cards in front of them.
        console.error('[drift-api] dealt hand write failed', error);
      }

      write({
        t: 'summary',
        id: newId('sb'),
        text: result.summaryText ?? `${cards.length} places for this day.`,
        total: cards.length,
      });
    };

    return ndjson(
      planStream({
        userId,
        tripId: trip.id,
        sessionId,
        ledger,
        prelude: [{ t: 'session', id: newId('sn'), sessionId, ask }],
        spec: {
          phase: 'suggest',
          system: buildSuggestSystemPrompt(),
          user: buildSuggestUserMessage({
            trip: {
              city: trip.city,
              country: trip.country,
              startDate: trip.startDate,
              endDate: trip.endDate,
            },
            date: body.date,
            taste: trip.taste,
            ask,
            items: items.map((item) => ({
              date: item.date,
              time: item.time,
              type: item.type,
              title: item.title,
              subtitle: item.subtitle,
              meta: item.meta ?? null,
            })),
            // A re-ask deals a new hand, so the last one is named to be
            // avoided rather than resent.
            previousCardNames: session.cards.map((card) => card.name),
            seeded: seeded.map((landmark) => ({
              placeId: landmark.placeId,
              name: landmark.name,
              description: landmark.seededDescription,
            })),
          }),
          tools: SUGGEST_TOOLS,
          review,
          hold: false,
          finish,
          emptyNote: "Can't verify places right now. Try again later.",
        },
      })
    );
  } catch (error) {
    return serverError(error);
  }
}
