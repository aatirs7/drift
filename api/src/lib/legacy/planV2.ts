import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

import { newId } from '../ids';
import { itemMetaSchema, itemTypes, offendingTransitField } from '../validation';
import { placeCategories, travelModes } from '../places';
import { type PlaceLedger, runPlaceTool, verifyPlace } from '../planGate';
import { newMeter, recordTurn, writeMeter } from '../planMeter';

/**
 * The v2 planner, frozen.
 *
 * This is the whole v2 stack (its block vocabulary, its prompt and its run
 * loop) moved into one file so that `/api/plan` keeps answering the shipped
 * client while the v3 flow is built beside it. It is not a second
 * implementation to maintain: it is the old one, parked, and it goes away with
 * the route the day the client stops calling it.
 *
 * Nothing new should import from here. Two things it deliberately does not
 * carry over, because they were removed from the gate rather than from v2:
 * the escape hatch that let one proposal a day have no placeId, and the
 * swappable alternatives list. Both made the shipped client slightly more
 * generous; neither is worth keeping a hole in the gate open for.
 */

const PLAN_V2_SCHEMA_VERSION = 1;

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
const TIME = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM');

const questionBlockSchema = z.object({
  t: z.literal('question'),
  id: z.string().min(1).max(80),
  text: z.string().min(1).max(300),
  chips: z.array(z.string().min(1).max(60)).min(2).max(6),
  multi: z.boolean().optional(),
});

const noteBlockSchema = z.object({
  t: z.literal('note'),
  id: z.string().min(1).max(80),
  text: z.string().min(1).max(300),
});

const dayHeaderBlockSchema = z.object({
  t: z.literal('dayHeader'),
  id: z.string().min(1).max(80),
  date: DATE,
  title: z.string().min(1).max(120),
});

const proposalBlockSchema = z
  .object({
    t: z.literal('proposal'),
    id: z.string().min(1).max(80),
    date: DATE,
    itemType: z.enum(itemTypes),
    meta: itemMetaSchema.nullable(),
    title: z.string().min(1).max(200),
    subtitle: z.string().max(300),
    time: TIME.nullable(),
    placeId: z.string().max(200).nullable(),
  })
  .superRefine((value, ctx) => {
    const offender = offendingTransitField(value.itemType, value.meta);
    if (offender) {
      ctx.addIssue({
        code: 'custom',
        path: ['meta', offender],
        message: `${offender} belongs to a flight or a train, not a ${value.itemType}`,
      });
    }
  });

const summaryBlockSchema = z.object({
  t: z.literal('summary'),
  id: z.string().min(1).max(80),
  text: z.string().min(1).max(300),
  accepted: z.number().int().min(0),
  total: z.number().int().min(0),
});

const modelBlockSchema = z.union([
  questionBlockSchema,
  noteBlockSchema,
  dayHeaderBlockSchema,
  proposalBlockSchema,
  summaryBlockSchema,
]);

const planBlockSchema = z.union([
  z.object({ t: z.literal('header'), version: z.number().int() }),
  modelBlockSchema,
]);

type ProposalBlock = z.infer<typeof proposalBlockSchema>;
type ModelBlock = z.infer<typeof modelBlockSchema>;

/** What the shipped client sends. Stateless: the whole conversation every time. */
export const planRequestSchema = z.object({
  tripId: z.string().min(1).max(80),
  scope: z.union([
    z.object({ kind: z.literal('day'), date: DATE }),
    z.object({ kind: z.literal('trip') }),
  ]),
  history: z.array(planBlockSchema).max(200).optional(),
  answers: z.record(z.string().max(80), z.array(z.string().max(60)).max(6)).optional(),
});

export type PlanTrip = {
  city: string;
  country: string;
  startDate: string;
  endDate: string;
};

export type PlanItem = {
  date: string;
  time: string;
  type: string;
  title: string;
  subtitle: string;
  meta: Record<string, string | undefined> | null;
};

const proposalSchema = {
  type: 'object',
  properties: {
    t: { const: 'proposal' },
    id: { type: 'string', description: 'Unique within this session.' },
    date: { type: 'string', description: 'YYYY-MM-DD, a day inside the trip.' },
    itemType: { type: 'string', enum: [...itemTypes] },
    meta: {
      type: ['object', 'null'],
      description:
        'from, to, code, depTime and arrTime are for flight and train only. address and confirmation may go on anything. No other keys are accepted.',
      properties: {
        from: { type: 'string' },
        to: { type: 'string' },
        code: { type: 'string', description: 'Flight or service number, for example SK983.' },
        depTime: { type: 'string', description: 'HH:MM, destination local.' },
        arrTime: { type: 'string', description: 'HH:MM, destination local.' },
        address: { type: 'string' },
        confirmation: { type: 'string' },
      },
      additionalProperties: false,
    },
    title: { type: 'string' },
    subtitle: { type: 'string', description: 'One short line. May be empty.' },
    time: { type: ['string', 'null'], description: 'HH:MM, destination local and naive.' },
    placeId: {
      type: ['string', 'null'],
      description: 'An id from a search_places result in this session.',
    },
  },
  required: ['t', 'id', 'date', 'itemType', 'meta', 'title', 'subtitle', 'time', 'placeId'],
  additionalProperties: false,
} as const;

const blockSchema = {
  anyOf: [
    {
      type: 'object',
      properties: {
        t: { const: 'dayHeader' },
        id: { type: 'string' },
        date: { type: 'string' },
        title: { type: 'string', description: 'A few words, for example "Arashiyama day".' },
      },
      required: ['t', 'id', 'date', 'title'],
      additionalProperties: false,
    },
    proposalSchema,
    {
      type: 'object',
      properties: {
        t: { const: 'question' },
        id: { type: 'string' },
        text: { type: 'string' },
        chips: { type: 'array', minItems: 2, maxItems: 6, items: { type: 'string' } },
        multi: { type: 'boolean' },
      },
      required: ['t', 'id', 'text', 'chips'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        t: { const: 'note' },
        id: { type: 'string' },
        text: { type: 'string', description: 'One dim line.' },
      },
      required: ['t', 'id', 'text'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        t: { const: 'summary' },
        id: { type: 'string' },
        text: { type: 'string' },
        accepted: { type: 'integer', description: 'Always 0. The user has not chosen yet.' },
        total: { type: 'integer', description: 'How many proposals you emitted.' },
      },
      required: ['t', 'id', 'text', 'accepted', 'total'],
      additionalProperties: false,
    },
  ],
} as const;

const PLAN_TOOLS: Anthropic.Tool[] = [
  {
    name: 'search_places',
    description:
      'Find real places near the destination. The only way to obtain a placeId. Nothing may be proposed without one from here.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Free text, for example "kaiseki dinner".' },
        category: { type: 'string', enum: [...placeCategories] },
        near: { type: 'string', description: 'Defaults to the trip destination.' },
      },
      required: ['query', 'category'],
    },
  },
  {
    name: 'check_open',
    description: 'Whether a place is open on a date. Run it before proposing the place for that day.',
    input_schema: {
      type: 'object',
      properties: {
        placeId: { type: 'string' },
        date: { type: 'string', description: 'YYYY-MM-DD.' },
      },
      required: ['placeId', 'date'],
    },
  },
  {
    name: 'travel_time',
    description:
      'Minutes between two places. Use it to pace a day. A null answer means unknown, so leave more room, not less.',
    input_schema: {
      type: 'object',
      properties: {
        fromPlaceId: { type: 'string' },
        toPlaceId: { type: 'string' },
        mode: { type: 'string', enum: [...travelModes] },
      },
      required: ['fromPlaceId', 'toPlaceId', 'mode'],
    },
  },
  {
    name: 'emit_blocks',
    description:
      'Send blocks to the traveller. This is the only way anything reaches them. The result tells you which blocks were forwarded and which were dropped, with the reason.',
    input_schema: {
      type: 'object',
      properties: { blocks: { type: 'array', minItems: 1, maxItems: 12, items: blockSchema } },
      required: ['blocks'],
    },
  },
];

function buildSystemPrompt(): string {
  return [
    'You plan days inside a trip that already exists in a travel app called Drift.',
    'You compose from a fixed vocabulary of blocks. You never write markup, styles or layout.',
    '',
    'THE RULE THAT IS NOT NEGOTIABLE',
    'Every proposal needs a placeId that came from a search_places result in this session,',
    'and that place must be open on the proposal date. The server checks both and silently',
    'drops anything that fails, so a placeId you did not just receive from a tool is wasted',
    'work.',
    '',
    'HOW TO WORK',
    '1. Read the booked items. They are fixed. Never propose anything that overlaps a',
    '   flight or train window, and never propose anything during a hotel check in.',
    '   Plan around them, and use them as anchors: the day starts where the traveller is.',
    '2. search_places for what the day needs, then check_open for the date you want it on.',
    '3. travel_time between consecutive places. No back to back bookings across town.',
    '4. emit_blocks: a dayHeader, then 4 to 6 proposals for that day, in time order.',
    '5. Finish with one summary block. Set accepted to 0: the traveller has not chosen yet.',
    '',
    'PACING AND TIMES',
    'Meals at sane local times: breakfast 08:00 to 09:30, lunch 12:00 to 13:30, dinner',
    '19:00 to 20:30, adjusted to local habit. Leave real gaps, and account for travel.',
    'Every time is destination local and naive, written HH:MM. Never convert a timezone.',
    '',
    'ITEM TYPES AND META',
    `itemType is one of ${itemTypes.join(', ')}. There is no transit type: a train is "train"`,
    'and a flight is "flight". meta may carry from, to, code, depTime and arrTime only on a',
    'flight or a train, and address or confirmation on anything. Any other key is rejected.',
    '"code" is the flight or service number. Never invent one, and never invent a',
    'confirmation code. A transit proposal is a suggestion to book, not a booking.',
    '',
    'QUESTIONS',
    'Ask at most one question in a session, and only when the answer genuinely changes the',
    'plan. Default sensibly instead of asking. Never ask twice.',
    '',
    'VOICE',
    'Plain and short. Titles are the name of the place. Subtitles are one line at most.',
    'No em dashes anywhere, in any block. Use commas, periods or parentheses.',
    `Block schema version ${PLAN_V2_SCHEMA_VERSION}.`,
  ].join('\n');
}

function buildUserMessage(input: {
  trip: PlanTrip;
  dates: string[];
  items: PlanItem[];
  answers: Record<string, string[]> | undefined;
  alreadyShown: number;
}): string {
  const { trip, dates, items, answers, alreadyShown } = input;

  const lines: string[] = [
    `Destination: ${trip.city}, ${trip.country}`,
    `Trip dates: ${trip.startDate} to ${trip.endDate}`,
    `Plan these days: ${dates.join(', ')}`,
    '',
  ];

  if (items.length === 0) {
    lines.push('Booked items on those days: none.');
  } else {
    lines.push('Booked items, fixed, plan around them:');
    for (const item of items) {
      const meta = item.meta
        ? Object.entries(item.meta)
            .filter(([, value]) => value !== undefined && value !== '')
            .map(([key, value]) => `${key}=${value}`)
            .join(' ')
        : '';
      lines.push(
        `- ${item.date} ${item.time || 'no time'} [${item.type}] ${item.title}` +
          (item.subtitle ? ` (${item.subtitle})` : '') +
          (meta ? ` {${meta}}` : '')
      );
    }
  }

  if (answers && Object.keys(answers).length > 0) {
    lines.push('', 'The traveller already answered:');
    for (const [id, chosen] of Object.entries(answers)) {
      lines.push(`- ${id}: ${chosen.join(', ')}`);
    }
    lines.push('Do not ask again.');
  }

  if (alreadyShown > 0) {
    lines.push(
      '',
      `${alreadyShown} blocks were already shown in this session. Continue from there rather than repeating them.`
    );
  }

  return lines.join('\n');
}

/** v2's gate, now a thin wrapper around the shared primitive. */
async function reviewProposal(
  ledger: PlaceLedger,
  block: ProposalBlock
): Promise<{ ok: true; block: ProposalBlock } | { ok: false; reason: string }> {
  if (block.placeId === null) {
    return {
      ok: false,
      reason: 'Every proposal needs a placeId from search_places.',
    };
  }

  const verdict = await verifyPlace(ledger, block.placeId, block.date);
  if (!verdict.ok) return { ok: false, reason: verdict.reason };

  // The provider's address is better than anything the model would write, and
  // it is what the Maps handoff opens. Filled in only when the model left the
  // field empty, so it never overwrites something deliberate.
  const meta =
    verdict.candidate.address && !block.meta?.address
      ? { ...(block.meta ?? {}), address: verdict.candidate.address }
      : block.meta;

  return { ok: true, block: { ...block, meta: meta ?? null } };
}

const DEFAULT_MODEL = 'claude-haiku-4-5';
const MAX_TURNS = 24;
const MAX_TOKENS = 32000;

function supportsAdaptiveThinking(model: string): boolean {
  return /^claude-(fable|mythos)-5|^claude-opus-(5|4-[678])|^claude-sonnet-(5|4-6)/.test(model);
}

export type PlanRunInput = {
  userId: string;
  tripId: string;
  trip: PlanTrip;
  dates: string[];
  items: PlanItem[];
  answers: Record<string, string[]> | undefined;
  historyCount: number;
  ledger: PlaceLedger;
};

const emitInput = z.object({ blocks: z.array(z.unknown()).min(1).max(12) });

export function planStream(input: PlanRunInput): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (block: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(block)}\n`));
      };

      write({ t: 'header', version: PLAN_V2_SCHEMA_VERSION });

      const meter = newMeter({
        userId: input.userId,
        tripId: input.tripId,
        // The retired route has no session and no v3 phase. Its rows are
        // labelled for what they are so the meter stays readable across both.
        sessionId: null,
        phase: 'legacy',
        model: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL,
      });

      try {
        await run(input, write, meter);
        meter.outcome = meter.cardsForwarded > 0 ? 'planned' : 'nothing_verified';
      } catch (error) {
        console.error('[drift-api] legacy planner failed', error);
        meter.outcome = 'error';
        write({ t: 'note', id: newId('nb'), text: 'Could not finish planning. Try again later.' });
      } finally {
        closed = true;
        controller.close();
        await writeMeter(meter);
      }
    },
  });
}

async function run(
  input: PlanRunInput,
  write: (block: unknown) => void,
  meter: ReturnType<typeof newMeter>
): Promise<void> {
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
          const review = await reviewProposal(input.ledger, block);
          if (!review.ok) {
            dropped.push({ id: block.id, reason: review.reason });
            meter.cardsDropped += 1;
            continue;
          }
          proposalsForwarded += 1;
          meter.cardsForwarded = proposalsForwarded;
          write(review.block);
          forwarded.push(block.id);
          continue;
        }

        if (block.t === 'summary') {
          summarySent = true;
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
        is_error: dropped.length > 0,
      });
    }

    messages.push({ role: 'user', content: results });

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
    write({
      t: 'summary',
      id: newId('sb'),
      text: `${proposalsForwarded} suggestions.`,
      accepted: 0,
      total: proposalsForwarded,
    });
  }
}

function blockId(raw: unknown): string {
  if (raw && typeof raw === 'object' && 'id' in raw && typeof raw.id === 'string') return raw.id;
  return 'unknown';
}

/** The header the friendly refusals in the route need. */
export const LEGACY_SCHEMA_VERSION = PLAN_V2_SCHEMA_VERSION;
