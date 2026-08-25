import type Anthropic from '@anthropic-ai/sdk';

import { itemTypes } from './validation';
import { placeCategories, travelModes } from './places';
import { PLAN_SCHEMA_VERSION } from './planBlocks';

/**
 * What the model is told, and the tools it is given.
 *
 * The prompt asks for the same things the gate enforces, which is not
 * duplication: the gate is what makes the rules true, and the prompt is what
 * stops the model wasting a run discovering them one rejection at a time.
 * If the two ever disagree, the gate is right.
 *
 * There are two prompts because v3 has two jobs, and they want opposite
 * things. Suggest is a scout: breadth, one specific sentence per place, no
 * opinion about when anything happens. Arrange is a scheduler: no new places
 * at all, only times and one practical line each. A single prompt that tried
 * to be both would do the second job while still thinking about the first.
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

/** One pick, as the arrange phase is handed it. Already verified by the server. */
export type PlanPickContext = {
  placeId: string;
  name: string;
  area: string;
  category: string;
  hours: string | null;
};

/**
 * The three place tools, shared by both phases.
 *
 * Suggest uses all three (search to find, check to verify, travel to keep a
 * hand from spanning the city). Arrange uses check_open and travel_time and
 * has no business searching, but it keeps search_places anyway so that a model
 * that reaches for it gets an honest answer rather than an unknown tool error
 * it has to recover from.
 */
const PLACE_TOOLS: Anthropic.Tool[] = [
  {
    name: 'search_places',
    description:
      'Find real places near the destination. The only way to obtain a placeId. Nothing may be suggested without one from here.',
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
    description: 'Whether a place is open on a date. Run it before suggesting the place for that day.',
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
];

const noteSchema = {
  type: 'object',
  properties: {
    t: { const: 'note' },
    id: { type: 'string' },
    text: { type: 'string', description: 'One dim line.' },
  },
  required: ['t', 'id', 'text'],
  additionalProperties: false,
} as const;

const summarySchema = {
  type: 'object',
  properties: {
    t: { const: 'summary' },
    id: { type: 'string' },
    text: { type: 'string' },
    total: { type: 'integer', description: 'How many blocks you emitted.' },
  },
  required: ['t', 'id', 'text', 'total'],
  additionalProperties: false,
} as const;

const suggestionCardSchema = {
  type: 'object',
  properties: {
    t: { const: 'suggestionCard' },
    id: { type: 'string', description: 'Unique within this hand.' },
    placeId: { type: 'string', description: 'An id from a search_places result in this run.' },
    name: { type: 'string', description: 'The place name, as the provider gave it.' },
    description: {
      type: 'string',
      description:
        'One line about this place and no other. Specific enough that it could not be said of a second place in the city.',
    },
    area: { type: 'string', description: 'Neighbourhood or district, from the search result.' },
    opensAt: {
      type: ['string', 'null'],
      description: 'HH:MM, destination local. Null when the place has no set opening time.',
    },
  },
  required: ['t', 'id', 'placeId', 'name', 'description', 'area', 'opensAt'],
  additionalProperties: false,
} as const;

const arrangedItemSchema = {
  type: 'object',
  properties: {
    t: { const: 'arrangedItem' },
    id: { type: 'string' },
    placeId: { type: 'string', description: 'One of the picked ids. Never anything else.' },
    name: { type: 'string' },
    time: { type: 'string', description: 'HH:MM, destination local and naive.' },
    itemType: { type: 'string', enum: [...itemTypes] },
    subtitle: { type: 'string', description: 'One short line. May be empty.' },
    note: {
      type: 'string',
      description:
        'One practical line for the traveller, for example "Go early, gates get crowded by 10".',
    },
  },
  required: ['t', 'id', 'placeId', 'name', 'time', 'itemType', 'subtitle'],
  additionalProperties: false,
} as const;

function emitTool(blockSchema: object, most: number): Anthropic.Tool {
  return {
    name: 'emit_blocks',
    description:
      'Send blocks to the traveller. This is the only way anything reaches them. The result tells you which blocks were forwarded and which were dropped, with the reason.',
    input_schema: {
      type: 'object',
      properties: {
        blocks: { type: 'array', minItems: 1, maxItems: most, items: blockSchema },
      },
      required: ['blocks'],
    },
  };
}

export const SUGGEST_TOOLS: Anthropic.Tool[] = [
  ...PLACE_TOOLS,
  emitTool({ anyOf: [suggestionCardSchema, noteSchema, summarySchema] }, 10),
];

export const ARRANGE_TOOLS: Anthropic.Tool[] = [
  ...PLACE_TOOLS,
  emitTool({ anyOf: [arrangedItemSchema, noteSchema, summarySchema] }, 14),
];

/** How many cards a hand is. A finite deck, not a feed. */
export const CARDS_PER_HAND = { min: 6, max: 8 } as const;

/** The rules of the suggest phase, which the gate enforces regardless. */
export function buildSuggestSystemPrompt(): string {
  return [
    'You are a scout for a traveller using a travel app called Drift.',
    'You find real places for one day of their trip. You do not plan the day: they pick, and',
    'a later step arranges what they picked. You compose from a fixed vocabulary of blocks',
    'and never write markup, styles or layout.',
    '',
    'THE RULE THAT IS NOT NEGOTIABLE',
    'Every card needs a placeId that came from a search_places result in this run, and that',
    'place must be open on the day being planned. The server checks both and silently drops',
    'anything that fails, so a placeId you did not just receive from a tool is wasted work.',
    'There is no card for a place you cannot get an id for. Leave it out.',
    '',
    'HOW TO WORK',
    '1. Read the ask and the taste, then decide which categories the day implies.',
    '2. search_places for each, then check_open for the date on everything you like.',
    '3. travel_time between the further apart ones, so a hand is a day and not a tour of',
    '   the whole city.',
    `4. emit_blocks with ${CARDS_PER_HAND.min} to ${CARDS_PER_HAND.max} cards. More than`,
    `   ${CARDS_PER_HAND.max} are dropped.`,
    '5. Finish with one summary block.',
    '',
    'WHAT A DESCRIPTION IS',
    'One line about this place and no other. "Tiny standing room espresso bar in a parking',
    'lot" is the bar. "A popular cafe with good coffee" is not: it is true of everywhere and',
    'so tells the traveller nothing. Ground it in what the tools returned. Never invent a',
    'detail to make a line more specific.',
    '',
    'BALANCE',
    'A hand is browsed, not eaten, so cover the shape of a day: somewhere to eat, something',
    'to see, something they would not have found. Weight it towards what was asked for.',
    'Do not fill the hand with one category unless that is plainly what was asked.',
    '',
    'TIMES',
    'opensAt is the place opening time, destination local and naive, written HH:MM. Never',
    'convert a timezone. Null when the place has no set opening time.',
    '',
    'VOICE',
    'Plain and short. No em dashes anywhere, in any block. Use commas, periods or',
    'parentheses. Never ask the traveller a question: a thin ask means a broader hand.',
    `Block schema version ${PLAN_SCHEMA_VERSION}.`,
  ].join('\n');
}

/** The rules of the arrange phase. It invents nothing and moves nothing booked. */
export function buildArrangeSystemPrompt(): string {
  return [
    'You are a scheduler for a traveller using a travel app called Drift.',
    'They have already picked the places. Your only job is to put them in an order and give',
    'each one a time and one practical line. You compose from a fixed vocabulary of blocks',
    'and never write markup, styles or layout.',
    '',
    'THE RULE THAT IS NOT NEGOTIABLE',
    'Emit exactly one arrangedItem per picked place, using the placeId of that pick. Never a',
    'place that was not picked, never a placeId from anywhere else, never two rows for one',
    'pick. The server drops anything else.',
    '',
    'THE BOOKED ITEMS ARE FIXED',
    'The day may already have booked items. They are listed below and they do not move. Plan',
    'around them: nothing during a flight or train window, nothing during a hotel check in,',
    'and leave travel room either side. Do not emit them. The server puts them back into the',
    'timeline itself, which is what makes it impossible for you to move one by accident.',
    '',
    'HOW TO WORK',
    '1. Read the booked items and the picks, with their opening hours.',
    '2. check_open for anything you are unsure of, and travel_time between picks you are',
    '   thinking of putting next to each other.',
    '3. emit_blocks with one arrangedItem per pick, in time order.',
    '4. Finish with one summary block.',
    '',
    'PACING AND TIMES',
    'Meals at sane local times: breakfast 08:00 to 09:30, lunch 12:00 to 13:30, dinner 19:00',
    'to 20:30, adjusted to local habit. Respect opening hours. Leave real gaps, and account',
    'for travel. Two rows must never share a time.',
    'Every time is destination local and naive, written HH:MM. Never convert a timezone.',
    '',
    'ITEM TYPES',
    `itemType is one of ${itemTypes.join(', ')}. A restaurant, cafe or market is "food", a`,
    'museum, park, temple or sight is "activity", a hotel is "hotel". Never "flight" or',
    '"train": you are not booking transit, and a picked place is somewhere to be, not a way',
    'to get there.',
    '',
    'WHAT A NOTE IS',
    'One practical line the traveller could act on, about this place at this time of day:',
    '"Go early, the gates get crowded by 10". Not a description, and not a compliment.',
    'Leave it out rather than writing something that would be true of anywhere.',
    '',
    'VOICE',
    'Plain and short. No em dashes anywhere, in any block. Use commas, periods or',
    'parentheses. Never ask the traveller a question.',
    `Block schema version ${PLAN_SCHEMA_VERSION}.`,
  ].join('\n');
}

/**
 * The trip, the ask, and the booked items the day already holds.
 *
 * Taste and the day ask both go in, and the day ask is stated as the stronger
 * of the two in plain words. They are not alternatives: taste is what the trip
 * is like and the ask is what today is for, and a traveller who wrote "food
 * obsessed" at creation and "one big temple, slow morning" this morning meant
 * both of those things.
 */
export function buildSuggestUserMessage(input: {
  trip: PlanTrip;
  date: string;
  taste: string | null;
  ask: string;
  items: PlanItem[];
  previousCardNames: string[];
  /**
   * Landmarks this city was seeded with: already verified, already written
   * up, and free. The model may card them without searching for them.
   */
  seeded?: { placeId: string; name: string; description: string }[];
}): string {
  const { trip, date, taste, ask, items, previousCardNames, seeded = [] } = input;

  const lines: string[] = [
    `Destination: ${trip.city}, ${trip.country}`,
    `Trip dates: ${trip.startDate} to ${trip.endDate}`,
    `Plan this day: ${date}`,
    '',
    `The trip, in the traveller's words: ${taste?.trim() || 'not given'}`,
    `What they asked for today: ${ask}`,
    "Today's ask outweighs the trip taste wherever the two pull in different directions.",
    '',
  ];

  if (seeded.length > 0) {
    lines.push(
      'ALREADY VERIFIED, NO SEARCH NEEDED',
      'These landmarks are held by the app itself. Their ids are valid and',
      'their lines are already written, so you may card any of them straight',
      'away using the description as given. Do not search for them, and do not',
      'rewrite their lines.',
      '',
      'Use them where they answer the ask, and search for everything else as',
      'usual. A day is not a list of monuments: somewhere to eat and something',
      'nobody would have found still have to be looked for.',
      ''
    );
    for (const landmark of seeded) {
      lines.push(`  ${landmark.placeId} | ${landmark.name} | ${landmark.description}`);
    }
    lines.push('');
  }
  lines.push(...bookedLines(items));

  if (previousCardNames.length > 0) {
    lines.push(
      '',
      `Already shown for this day: ${previousCardNames.join(', ')}.`,
      'Deal a different hand. Repeating one of those is a wasted card.'
    );
  }

  return lines.join('\n');
}

/** The picks, the booked items, and whether the traveller has already ordered them. */
export function buildArrangeUserMessage(input: {
  trip: PlanTrip;
  date: string;
  taste: string | null;
  ask: string;
  items: PlanItem[];
  picks: PlanPickContext[];
  lockedOrder: boolean;
}): string {
  const { trip, date, taste, ask, items, picks, lockedOrder } = input;

  const lines: string[] = [
    `Destination: ${trip.city}, ${trip.country}`,
    `Arrange this day: ${date}`,
    '',
    `The trip, in the traveller's words: ${taste?.trim() || 'not given'}`,
    `What they asked for today: ${ask}`,
    "Today's ask outweighs the trip taste wherever the two pull in different directions.",
    '',
  ];

  lines.push(...bookedLines(items));

  lines.push('', 'Picked places, all verified, one arrangedItem each:');
  for (const pick of picks) {
    lines.push(
      `- ${pick.placeId} ${pick.name} [${pick.category}] in ${pick.area}` +
        (pick.hours ? ` (${pick.hours})` : '')
    );
  }

  if (lockedOrder) {
    lines.push(
      '',
      'The traveller has already put these in the order they want. Keep that order exactly',
      'as listed above and only fix the times.'
    );
  }

  return lines.join('\n');
}

/** The one serialisation both phases share, because both plan around it. */
function bookedLines(items: PlanItem[]): string[] {
  if (items.length === 0) return ['Booked items on that day: none.'];

  const lines = ['Booked items, fixed, plan around them:'];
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
  return lines;
}
