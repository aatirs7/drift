import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import { newId } from './ids';
import {
  PLAN_SCHEMA_VERSION,
  type ModelBlock,
  type PlanPhase,
  modelBlockSchema,
} from './planBlocks';
import { type PlanMeter, newMeter, recordTurn, writeMeter } from './planMeter';
import { type PlaceLedger, runPlaceTool } from './planGate';

/**
 * One call to the model: the conversation, the tools, and the NDJSON.
 *
 * The model does not write the stream. It calls emit_blocks, every block is
 * validated against the schema and put through the gate, and only what
 * survives is written out as a line. That indirection is the whole design: it
 * is what lets the server drop a block the user was never meant to see and
 * tell the model why, in the same breath, without the client ever knowing
 * there was a candidate.
 *
 * v3 has two phases and this file is deliberately ignorant of which one it is
 * running. The caller hands it a system prompt, a user message, a tool set, a
 * review function and a finish step, and gets a stream back. Everything that
 * differs between dealing a hand and arranging a day lives in the routes,
 * because the loop, the turn cap, the drop protocol and the meter do not
 * differ at all.
 *
 * The stream itself is stateless. What persists is the session row, and that
 * is written by the route in the finish step, not here.
 */

/**
 * The default is the cheapest Claude model that reliably does tool use with
 * structured output, which is what this workload actually needs: composition
 * against a set of constraints, with the verification gate catching what a
 * deeper model would have caught by reasoning. Override with ANTHROPIC_MODEL.
 */
const DEFAULT_MODEL = 'claude-haiku-4-5';

/**
 * Adaptive thinking and the effort control arrived with the 4.6 generation.
 * Older models reject `output_config.effort` outright and do not understand
 * `thinking: adaptive`, so the parameters have to follow the model rather
 * than being hardcoded. Getting this wrong is a 400, not a degradation.
 */
function supportsAdaptiveThinking(model: string): boolean {
  return /^claude-(fable|mythos)-5|^claude-opus-(5|4-[678])|^claude-sonnet-(5|4-6)/.test(model);
}

/**
 * How many times the model may take a turn.
 *
 * A hand is roughly 5 to 15 tool calls and an arrange is fewer, and the model
 * batches several per turn, so this is generous. It exists so a model that
 * gets into a loop costs a bounded amount rather than the whole request
 * timeout.
 */
const MAX_TURNS = 24;

/** Streaming, because a long run can exceed a non streaming HTTP timeout. */
const MAX_TOKENS = 32000;

export type Review = { ok: true; block: ModelBlock } | { ok: false; reason: string };

export type Write = (block: unknown) => void;

/** Everything that differs between the two phases. */
export type PhaseSpec = {
  phase: PlanPhase;
  system: string;
  user: string;
  tools: Anthropic.Tool[];
  /**
   * The gate for one block, in this phase's terms. A dropped block's reason is
   * written for the model, because that is where it goes.
   */
  review(block: ModelBlock): Promise<Review>;
  /**
   * Whether blocks must be withheld until the run ends.
   *
   * Suggest streams: a card is finished the moment it passes the gate, and the
   * feed fills in as they arrive. Arrange cannot, because a timeline has to be
   * written in time order and the server still has to merge the day's booked
   * items into it and work out the travel legs. A row the client had already
   * drawn could not then be put in its right place.
   */
  hold: boolean;
  /** Runs after the model stops, with everything that passed the gate. */
  finish(result: { forwarded: ModelBlock[]; summaryText: string | null }, write: Write): Promise<void>;
  /** The dim line when nothing survived the gate. Never an alert. */
  emptyNote: string;
};

export type PlanRunInput = {
  /** Only for the cost meter. The run itself never sees these. */
  userId: string;
  tripId: string;
  sessionId: string;
  /** The place ledger, already seeded with whatever this phase is allowed to trust. */
  ledger: PlaceLedger;
  /** Written straight after the header, before the model runs. The session block. */
  prelude: unknown[];
  spec: PhaseSpec;
};

const emitInput = z.object({ blocks: z.array(z.unknown()).min(1).max(14) });

/**
 * The NDJSON body. One block per line, header first.
 *
 * The stream is opened only after the request has been validated, because the
 * status code is fixed the moment the first byte leaves. Everything that can
 * still go wrong from here is reported as a note block inside a 200, which is
 * also what the spec asks for: failures are dim lines, never alerts.
 */
export function planStream(input: PlanRunInput): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write: Write = (block) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(block)}\n`));
      };

      write({ t: 'header', version: PLAN_SCHEMA_VERSION });
      for (const block of input.prelude) write(block);

      const meter = newMeter({
        userId: input.userId,
        tripId: input.tripId,
        sessionId: input.sessionId,
        phase: input.spec.phase,
        model: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL,
      });

      try {
        await run(input, write, meter);
        meter.outcome = meter.cardsForwarded > 0 ? 'ok' : 'nothing_verified';
      } catch (error) {
        logModelError(error);
        meter.outcome = 'error';
        write({ t: 'note', id: newId('nb'), text: 'Could not finish. Try again in a moment.' });
      } finally {
        // Before the close, not after it.
        //
        // Writing the meter after `controller.close()` reads better and loses
        // the row: this runs on a serverless platform, and the response stream
        // ending is what tells the platform the invocation is finished, so the
        // insert races a process that is already being torn down. It lost
        // every v3 row until this moved.
        //
        // The user is not kept waiting by this in any way that matters. Every
        // block they will see has already been written; all that is deferred
        // is the end of a stream they have finished reading, by one insert.
        // writeMeter still never throws, because measurement must not be able
        // to break the thing it measures.
        await writeMeter(meter);
        closed = true;
        controller.close();
      }
    },
  });
}

/**
 * Tools, with the last one marked so the whole block is cached.
 *
 * A cache breakpoint covers everything before it, so one mark on the final
 * tool caches the system prompt and every tool definition together. These do
 * not change within a session or between sessions, and they are resent in
 * full on every turn of a loop that runs four to eight times.
 */
function cacheableTools(tools: Anthropic.Tool[]): Anthropic.Tool[] {
  if (tools.length === 0) return tools;
  return tools.map((tool, index) =>
    index === tools.length - 1
      ? { ...tool, cache_control: { type: 'ephemeral' as const } }
      : tool
  );
}

/**
 * Move the conversation's cache breakpoint to the end of what is now settled.
 *
 * This is the one that matters. A tool loop resends the whole conversation
 * every turn, and the conversation grows by a tool result each time, so by the
 * fourth turn the same search results have been bought four times. Marking the
 * last message means everything before it is read from cache at a tenth of the
 * price, and only the newest exchange is paid for in full.
 *
 * The previous mark is cleared first because the number of breakpoints in one
 * request is capped, and an old one is worth nothing: the cache is a prefix,
 * so the furthest mark forward is the only one that decides how much of it is
 * reused.
 */
function markCachePoint(messages: Anthropic.MessageParam[]): void {
  for (const message of messages) {
    if (typeof message.content === 'string') continue;
    for (const block of message.content) {
      if ('cache_control' in block) delete (block as { cache_control?: unknown }).cache_control;
    }
  }

  const last = messages[messages.length - 1];
  if (!last || typeof last.content === 'string' || last.content.length === 0) return;
  const block = last.content[last.content.length - 1];
  (block as { cache_control?: { type: 'ephemeral' } }).cache_control = { type: 'ephemeral' };
}

async function run(input: PlanRunInput, write: Write, meter: PlanMeter): Promise<void> {
  const { spec } = input;
  const client = new Anthropic();
  const model = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;

  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: spec.user }];

  const forwarded: ModelBlock[] = [];
  let summaryText: string | null = null;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    // The prefix of this request is identical to the last one, so it is read
    // from the cache rather than bought again. See markCachePoint.
    markCachePoint(messages);

    const stream = client.messages.stream({
      model,
      max_tokens: MAX_TOKENS,
      system: [{ type: 'text', text: spec.system, cache_control: { type: 'ephemeral' } }],
      tools: cacheableTools(spec.tools),
      // Only on models that have them. This is composition against a set of
      // constraints, not a reasoning benchmark, and the gate catches the
      // mistakes that deeper thinking would have caught anyway.
      ...(supportsAdaptiveThinking(model)
        ? { thinking: { type: 'adaptive' as const }, output_config: { effort: 'medium' as const } }
        : {}),
      messages,
    });

    const message = await stream.finalMessage();
    recordTurn(
      meter,
      message.usage,
      message.content.filter((block) => block.type === 'tool_use').length
    );
    messages.push({ role: 'assistant', content: message.content });

    if (message.stop_reason === 'refusal') {
      write({ t: 'note', id: newId('nb'), text: 'Could not do this one. Try a different ask.' });
      return;
    }

    // The model paused itself. Sending the turn back is how it resumes.
    if (message.stop_reason === 'pause_turn') continue;

    const toolUses = message.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use'
    );
    if (toolUses.length === 0) break;

    const results: Anthropic.ToolResultBlockParam[] = [];

    for (const call of toolUses) {
      if (call.name !== 'emit_blocks') {
        const outcome = await runPlaceTool(input.ledger, call.name, call.input);
        results.push({
          type: 'tool_result',
          tool_use_id: call.id,
          content: JSON.stringify(outcome.result),
          is_error: outcome.isError,
        });
        continue;
      }

      const parsed = emitInput.safeParse(call.input);
      if (!parsed.success) {
        results.push({
          type: 'tool_result',
          tool_use_id: call.id,
          content: JSON.stringify({ error: z.prettifyError(parsed.error) }),
          is_error: true,
        });
        continue;
      }

      const sent: string[] = [];
      const dropped: Array<{ id: string; reason: string }> = [];

      for (const raw of parsed.data.blocks) {
        const shape = modelBlockSchema.safeParse(raw);
        if (!shape.success) {
          dropped.push({
            id: blockId(raw),
            reason: `Does not match the block schema: ${z.prettifyError(shape.error)}`,
          });
          meter.cardsDropped += 1;
          continue;
        }

        const block: ModelBlock = shape.data;

        // The summary is the model saying it has finished, and its counts are
        // the server's to state, since the server is the one that knows what
        // survived the gate. So the text is kept and the block is not.
        if (block.t === 'summary') {
          summaryText = block.text;
          sent.push(block.id);
          continue;
        }

        const review = await spec.review(block);
        if (!review.ok) {
          dropped.push({ id: block.id, reason: review.reason });
          meter.cardsDropped += 1;
          continue;
        }

        forwarded.push(review.block);
        meter.cardsForwarded = forwarded.length;
        if (!spec.hold) write(review.block);
        sent.push(block.id);
      }

      results.push({
        type: 'tool_result',
        tool_use_id: call.id,
        content: JSON.stringify({ forwarded: sent, dropped }),
        // A dropped block is reported as an error so the model treats it as
        // something to fix rather than as news.
        is_error: dropped.length > 0,
      });
    }

    messages.push({ role: 'user', content: results });

    if (summaryText !== null) break;
  }

  if (forwarded.length === 0) {
    write({ t: 'note', id: newId('nb'), text: spec.emptyNote });
    return;
  }

  await spec.finish({ forwarded, summaryText }, write);
}

/** A best effort id for a block that failed to parse, so the model can match it. */
function blockId(raw: unknown): string {
  if (raw && typeof raw === 'object' && 'id' in raw && typeof raw.id === 'string') return raw.id;
  return 'unknown';
}

/** Typed SDK errors, not string matching. Logged, never shown to the user. */
function logModelError(error: unknown): void {
  if (error instanceof Anthropic.RateLimitError) {
    console.error('[drift-api] planner rate limited', error.status);
    return;
  }
  if (error instanceof Anthropic.AuthenticationError) {
    console.error('[drift-api] planner auth failed, check ANTHROPIC_API_KEY');
    return;
  }
  if (error instanceof Anthropic.BadRequestError) {
    console.error('[drift-api] planner request rejected', error.message);
    return;
  }
  if (error instanceof Anthropic.APIError) {
    console.error(`[drift-api] planner API error ${error.status}`, error.message);
    return;
  }
  console.error('[drift-api] planner failed', error);
}
