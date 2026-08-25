import type { PlanSessionCard } from '@/db/schema';

import { PLAN_SCHEMA_VERSION } from './planBlocks';
import { newId } from './ids';

/**
 * The two shapes a planner response ever takes.
 *
 * Shared by both phases because the conventions are the point: NDJSON rather
 * than server sent events, since the client renders whole blocks and a partial
 * line is nothing; and nosniff, because a browser guessing at this content
 * type would be guessing about something a user's own request produced.
 */

/** The raw response. Not NextResponse.json: the body is a stream of lines. */
export function ndjson(stream: ReadableStream<Uint8Array>): Response {
  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/**
 * A stream that is only a header and some blocks. Used for friendly refusals.
 *
 * A refusal is a 200 with a dim line in it, not a status code. Running out of
 * daily planning sessions is not an error the user made, and it reads better
 * in the feed than it would in an alert.
 */
export function noteStream(text: string, before: unknown[] = []): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const line = (block: unknown) => encoder.encode(`${JSON.stringify(block)}\n`);

  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(line({ t: 'header', version: PLAN_SCHEMA_VERSION }));
      for (const block of before) controller.enqueue(line(block));
      controller.enqueue(line({ t: 'note', id: newId('nb'), text }));
      controller.close();
    },
  });
}

/**
 * The hand a session was already dealt, streamed back as it first went out.
 *
 * No model, no provider, no quota. Every card in here was verified when it was
 * dealt, and re-verifying on a resume would turn a free action into a metered
 * one to answer a question nobody asked. A venue that has closed for good in
 * the meantime is caught at arrange, which does check again.
 *
 * This is what separates resuming from re-asking. Someone who picked two
 * places, closed the app and came back is not asking for anything new: they
 * are asking to see what they were looking at. Dealing a fresh hand would lose
 * the cards their picks refer to and would bill them for it.
 */
export function replayStream(input: {
  sessionId: string;
  ask: string;
  cards: PlanSessionCard[];
}): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const line = (block: unknown) => encoder.encode(`${JSON.stringify(block)}\n`);

  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(line({ t: 'header', version: PLAN_SCHEMA_VERSION }));
      controller.enqueue(
        line({ t: 'session', id: newId('sn'), sessionId: input.sessionId, ask: input.ask })
      );
      for (const card of input.cards) {
        controller.enqueue(
          line({
            t: 'suggestionCard',
            id: newId('sc'),
            placeId: card.placeId,
            name: card.name,
            description: card.description,
            area: card.area,
            opensAt: card.opensAt ?? null,
            photoRef: card.photoRef ?? null,
          })
        );
      }
      controller.enqueue(
        line({
          t: 'summary',
          id: newId('sm'),
          text: `${input.cards.length} places for this day.`,
          total: input.cards.length,
        })
      );
      controller.close();
    },
  });
}
