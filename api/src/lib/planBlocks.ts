import { z } from 'zod';

import { itemMetaSchema, itemTypes, offendingTransitField } from './validation';

/**
 * The server's copy of the planner wire format.
 *
 * The shapes themselves live in src/data/planBlocks.ts at the repo root,
 * because the client is the side that has to refuse to trust what it is sent.
 * This is the zod mirror: the server validates every block the model produces
 * against it, and anything that does not fit is dropped rather than streamed.
 *
 * It is built on itemMetaSchema from validation.ts on purpose, not on a
 * lookalike. That schema is strict, and it is what the accept step runs when
 * the user taps "Add 3 items". A block validated against a slightly different
 * shape here would sail through the stream, get accepted, and then be rejected
 * with a 400 after the user had already said yes. Sharing the schema is what
 * makes that impossible rather than merely unlikely.
 *
 * The same reasoning applies to the vocabulary. There is no 'transit' item
 * type and no meta.mode: transit is `flight` or `train`, and the flight or
 * service number is `code`. The Phase 5 spec predates the structured items
 * validator and says otherwise. The validator wins.
 */

/** Bumped when a change would break an older client. Mirrors the app's copy. */
export const PLAN_SCHEMA_VERSION = 1;

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
const TIME = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM');

const headerBlockSchema = z.object({
  t: z.literal('header'),
  version: z.number().int(),
});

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

/**
 * A proposal, in the shape it will be written in if accepted.
 *
 * `placeId` is the verification receipt, and this schema deliberately does not
 * check it: shape is a different question from provenance, and provenance is
 * settled in planGate.ts against what the tools actually returned.
 */
export const proposalBlockSchema = z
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
    alternatives: z
      .array(z.object({ title: z.string().min(1).max(200), placeId: z.string().max(200) }))
      .max(3)
      .optional(),
  })
  .superRefine((value, ctx) => {
    // The same per-type meta rule the accept step enforces, run here so a
    // departure time on a restaurant never reaches the user in the first place.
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

/** Everything the model may emit. The header is the server's alone. */
export const modelBlockSchema = z.union([
  questionBlockSchema,
  noteBlockSchema,
  dayHeaderBlockSchema,
  proposalBlockSchema,
  summaryBlockSchema,
]);

export const planBlockSchema = z.union([headerBlockSchema, modelBlockSchema]);

export type ProposalBlock = z.infer<typeof proposalBlockSchema>;
export type ModelBlock = z.infer<typeof modelBlockSchema>;
export type PlanBlock = z.infer<typeof planBlockSchema>;

/** What the client sends. Stateless: the whole conversation goes every time. */
export const planRequestSchema = z.object({
  tripId: z.string().min(1).max(80),
  scope: z.union([
    z.object({ kind: z.literal('day'), date: DATE }),
    z.object({ kind: z.literal('trip') }),
  ]),
  history: z.array(planBlockSchema).max(200).optional(),
  answers: z.record(z.string().max(80), z.array(z.string().max(60)).max(6)).optional(),
});

export type PlanRequest = z.infer<typeof planRequestSchema>;
