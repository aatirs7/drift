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
