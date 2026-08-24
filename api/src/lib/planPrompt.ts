import type Anthropic from '@anthropic-ai/sdk';

import { itemTypes } from './validation';
import { placeCategories, travelModes } from './places';
import { PLAN_SCHEMA_VERSION } from './planBlocks';

/**
 * What the model is told, and the tools it is given.
 *
 * The prompt asks for the same things the gate enforces, which is not
 * duplication: the gate is what makes the rules true, and the prompt is what
 * stops the model wasting a session discovering them one rejection at a time.
 * If the two ever disagree, the gate is right.
 *
 * The model never emits markup, styles or layout. It calls emit_blocks with
 * blocks from a fixed vocabulary, the server validates and gates each one, and
 * the client renders them with components that already exist.
 */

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
      description: 'An id from a search_places result in this session, or null.',
    },
    alternatives: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, placeId: { type: 'string' } },
        required: ['title', 'placeId'],
        additionalProperties: false,
      },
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

export const PLAN_TOOLS: Anthropic.Tool[] = [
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

/** The one thing in this file the model may not talk its way around. */
export function buildSystemPrompt(): string {
  return [
    'You plan days inside a trip that already exists in a travel app called Drift.',
    'You compose from a fixed vocabulary of blocks. You never write markup, styles or layout.',
    '',
    'THE RULE THAT IS NOT NEGOTIABLE',
    'Every proposal needs a placeId that came from a search_places result in this session,',
    'and that place must be open on the proposal date. The server checks both and silently',
    'drops anything that fails, so a placeId you did not just receive from a tool is wasted',
    'work. The single exception is itemType "other" with placeId null, for things that are',
    'not venues (a walk, a neighbourhood wander). At most one of those per day.',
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
    `Block schema version ${PLAN_SCHEMA_VERSION}.`,
  ].join('\n');
}

/** The trip, its booked items and what the traveller has already been shown. */
export function buildUserMessage(input: {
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
