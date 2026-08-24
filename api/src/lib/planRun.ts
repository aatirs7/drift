import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import { newId } from './ids';
import { PLAN_SCHEMA_VERSION, modelBlockSchema, type ModelBlock } from './planBlocks';
import { type PlanMeter, newMeter, recordTurn, writeMeter } from './planMeter';
import { type PlanSession, reviewProposal, runPlaceTool } from './planGate';
import {
  PLAN_TOOLS,
  type PlanItem,
  type PlanTrip,
  buildSystemPrompt,
  buildUserMessage,
} from './planPrompt';

/**
 * One planning session: the model conversation, the tools, and the NDJSON.
 *
 * The model does not write the stream. It calls emit_blocks, every block is
 * validated against the schema and put through the gate, and only what
 * survives is written out as a line. That indirection is the whole design: it
 * is what lets the server drop a block the user was never meant to see and
 * tell the model why, in the same breath, without the client ever knowing
 * there was a candidate.
 *
 * Nothing here is persisted. A user who closes the sheet mid stream leaves
 * nothing behind, which is what the spec promises.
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
 * A trip plan is roughly 15 to 30 tool calls, and the model batches several
 * per turn, so this is generous. It exists so a model that gets into a loop
 * costs a bounded amount rather than the whole request timeout.
 */
const MAX_TURNS = 24;

/** Streaming, because a long plan can exceed a non streaming HTTP timeout. */
const MAX_TOKENS = 32000;

export type PlanRunInput = {
  /** Only for the cost meter. The plan itself never sees these. */
  userId: string;
  tripId: string;
  trip: PlanTrip;
  dates: string[];
  items: PlanItem[];
  answers: Record<string, string[]> | undefined;
  historyCount: number;
  session: PlanSession;
};

const emitInput = z.object({ blocks: z.array(z.unknown()).min(1).max(12) });

/**
 * The NDJSON body. One block per line, header first.
 *
 * The stream is opened only after the request has been validated, because the
 * status code is fixed the moment the first byte leaves. Everything that can
 * still go wrong from here is reported as a note block inside a 200, which is
 * also what the spec asks for: failures are dim lines in the sheet, never
 * alerts.
 */
export function planStream(input: PlanRunInput): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (block: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(block)}\n`));
      };

      write({ t: 'header', version: PLAN_SCHEMA_VERSION });

      const meter = newMeter(
        input.userId,
        input.tripId,
        process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL
      );

      try {
        await run(input, write, meter);
        meter.outcome = meter.proposalsForwarded > 0 ? 'planned' : 'nothing_verified';
      } catch (error) {
        logModelError(error);
        meter.outcome = 'error';
        write({ t: 'note', id: newId('nb'), text: 'Could not finish planning. Try again later.' });
      } finally {
        closed = true;
        controller.close();
        // After the stream closes: the user already has their plan, and the
        // meter must never be able to break what it measures.
        await writeMeter(meter);
      }
    },
  });
}

type Write = (block: unknown) => void;

async function run(input: PlanRunInput, write: Write, meter: PlanMeter): Promise<void> {
  const client = new Anthropic();
  const model = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;

  const messages: Anthropic.MessageParam[] = [
    {
      role: 'user',
      content: buildUserMessage({
        trip: input.trip,
        dates: input.dates,
        items: input.items,
        answers: input.answers,
        alreadyShown: input.historyCount,
      }),
    },
  ];

  let proposalsForwarded = 0;
  let summarySent = false;
  let questionSent = false;

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const stream = client.messages.stream({
      model,
      max_tokens: MAX_TOKENS,
      system: buildSystemPrompt(),
      tools: PLAN_TOOLS,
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
      write({ t: 'note', id: newId('nb'), text: 'Could not plan this one. Try a different day.' });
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
        const outcome = await runPlaceTool(input.session, call.name, call.input);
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

      const forwarded: string[] = [];
      const dropped: Array<{ id: string; reason: string }> = [];

      for (const raw of parsed.data.blocks) {
        const shape = modelBlockSchema.safeParse(raw);
        if (!shape.success) {
          dropped.push({
            id: blockId(raw),
            reason: `Does not match the block schema: ${z.prettifyError(shape.error)}`,
          });
          continue;
        }

        const block: ModelBlock = shape.data;

        if (block.t === 'question') {
          if (questionSent) {
            dropped.push({ id: block.id, reason: 'One question per session, and it was asked.' });
            continue;
          }
          questionSent = true;
          write(block);
          forwarded.push(block.id);
          continue;
        }

        if (block.t === 'proposal') {
          const review = await reviewProposal(input.session, block);
          if (!review.ok) {
            dropped.push({ id: block.id, reason: review.reason });
            meter.proposalsDropped += 1;
            continue;
          }
          proposalsForwarded += 1;
          meter.proposalsForwarded = proposalsForwarded;
          write(review.block);
          forwarded.push(block.id);
          continue;
        }

        if (block.t === 'summary') {
          summarySent = true;
          // The counts are the server's to state, since the server is the one
          // that knows what survived the gate.
          write({ ...block, accepted: proposalsForwarded, total: proposalsForwarded });
          forwarded.push(block.id);
          continue;
        }

        write(block);
        forwarded.push(block.id);
      }

      results.push({
        type: 'tool_result',
        tool_use_id: call.id,
        content: JSON.stringify({ forwarded, dropped }),
        // A dropped block is reported as an error so the model treats it as
        // something to fix rather than as news.
        is_error: dropped.length > 0,
      });
    }

    messages.push({ role: 'user', content: results });

    // A question stops the run. The client answers it and posts again, with
    // the answer in `answers`, because the endpoint is stateless.
    if (questionSent) return;
    if (summarySent) return;
  }

  if (proposalsForwarded === 0) {
    write({
      t: 'note',
      id: newId('nb'),
      text: "Can't verify places right now. Try again later.",
    });
    return;
  }

  if (!summarySent) {
    // The model stopped without one. The sheet needs a summary to offer the
    // confirm button at all, so the server writes it.
    write({
      t: 'summary',
      id: newId('sb'),
      text: `${proposalsForwarded} suggestions.`,
      accepted: 0,
      total: proposalsForwarded,
    });
  }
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
