import { z } from 'zod';

import { itemMetaSchema, itemTypes } from './validation';
import { travelModes } from './places';

/**
 * The server's copy of the planner wire format, v3.
 *
 * The shapes themselves live in src/data/planBlocks.ts at the repo root,
 * because the client is the side that has to refuse to trust what it is sent.
 * This is the zod mirror: the server validates every block the model produces
 * against it, and anything that does not fit is dropped rather than streamed.
 *
 * It is built on itemMetaSchema from validation.ts on purpose, not on a
 * lookalike. That schema is strict, and it is what the accept step runs when
 * the user taps "Add day to trip". A block validated against a slightly
 * different shape here would sail through the stream, get accepted, and then
 * be rejected with a 400 after the user had already said yes. Sharing the
 * schema is what makes that impossible rather than merely unlikely.
 *
 * The same reasoning applies to the vocabulary. There is no 'transit' item
 * type and no meta.mode: transit is `flight` or `train`, and the flight or
 * service number is `code`. The Phase 5 spec predates the structured items
 * validator and says otherwise. The validator wins.
 *
 * v3 has no free text card and no question. The model scouts and it
 * schedules, so the only things it may say are: here is a place I found and
 * verified, here is where it goes in the day, and one dim line when something
 * went wrong.
 */

/** Bumped when a change would break an older client. Mirrors the app's copy. */
export const PLAN_SCHEMA_VERSION = 3;

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
const TIME = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM');

/**
 * The two phases, and the only two things this planner does.
 *
 * They are separate endpoints and separate prompts, but one session, so the
 * name travels with the cost meter row and with every request schema below.
 */
export const planPhases = ['suggest', 'arrange'] as const;
export type PlanPhase = (typeof planPhases)[number];

const headerBlockSchema = z.object({
  t: z.literal('header'),
  version: z.number().int(),
});

/** The server's block, not the model's. It knows the session id; the model does not. */
const sessionBlockSchema = z.object({
  t: z.literal('session'),
  id: z.string().min(1).max(80),
  sessionId: z.string().min(1).max(80),
  ask: z.string().max(600),
});

const noteBlockSchema = z.object({
  t: z.literal('note'),
  id: z.string().min(1).max(80),
  text: z.string().min(1).max(300),
});

/**
 * One card in the results feed.
 *
 * `placeId` is the verification receipt, and this schema deliberately does not
 * check it: shape is a different question from provenance, and provenance is
 * settled in planGate.ts against what the tools actually returned.
 *
 * `photoRef` is nullable because the stub provider has no photos, and a stock
 * image matched on a venue's name is not a photo of that venue. The card
 * renders a monochrome field instead.
 */
export const suggestionCardBlockSchema = z.object({
  t: z.literal('suggestionCard'),
  id: z.string().min(1).max(80),
  placeId: z.string().min(1).max(200),
  // The same cap `title` has in createItemSchema, since this name is what gets
  // written if the card is picked, arranged and confirmed.
  name: z.string().min(1).max(200),
  description: z.string().min(1).max(200),
  area: z.string().max(120),
  opensAt: TIME.nullable(),
  /**
   * Optional because the model is not allowed to supply it.
   *
   * A photo reference is a fact about a provider's catalogue, not something a
   * model can know, so the tool schema does not offer the field and the gate
   * fills it in from the verified candidate. Requiring it here meant every
   * card the model emitted failed to parse and was dropped as malformed, and
   * a hand of eight verified places arrived as an empty feed. Nothing in the
   * pipeline said so, because the drop is silent by design and the meter row
   * that would have shown it was being lost separately.
   *
   * Anything the model cannot see must not be required of it.
   */
  photoRef: z.string().max(400).nullable().optional(),
});

/**
 * One row of the arranged day.
 *
 * The only meta an arranged row ever writes is an address, so the field is
 * taken straight off itemMetaSchema rather than restated: same 300 character
 * cap here as at the accept step. There is no per-type check to run, because
 * `address` is legal on every item type and the transit fields are not
 * reachable from this block at all. That is deliberate, not an oversight: a
 * planner that could set `code` would be a planner that could invent a flight
 * number.
 */
export const arrangedItemBlockSchema = z.object({
  t: z.literal('arrangedItem'),
  id: z.string().min(1).max(80),
  /** Null exactly when this is an echo of an item the day already had. */
  placeId: z.string().min(1).max(200).nullable(),
  existingItemId: z.string().min(1).max(80).optional(),
  name: z.string().min(1).max(200),
  time: TIME,
  itemType: z.enum(itemTypes),
  subtitle: z.string().max(300),
  note: z.string().max(200).optional(),
  photoRef: z.string().max(400).nullable().optional(),
  address: itemMetaSchema.shape.address,
  travelToNext: z
    .object({
      minutes: z.number().int().min(0).max(600),
      mode: z.enum(travelModes),
    })
    .optional(),
});

const summaryBlockSchema = z.object({
  t: z.literal('summary'),
  id: z.string().min(1).max(80),
  text: z.string().min(1).max(300),
  total: z.number().int().min(0),
});

/** Everything the model may emit. The header and the session are the server's. */
export const modelBlockSchema = z.union([
  noteBlockSchema,
  suggestionCardBlockSchema,
  arrangedItemBlockSchema,
  summaryBlockSchema,
]);

export const planBlockSchema = z.union([headerBlockSchema, sessionBlockSchema, modelBlockSchema]);

export type SuggestionCardBlock = z.infer<typeof suggestionCardBlockSchema>;
export type ArrangedItemBlock = z.infer<typeof arrangedItemBlockSchema>;
export type ModelBlock = z.infer<typeof modelBlockSchema>;
export type PlanBlock = z.infer<typeof planBlockSchema>;

/**
 * What the client sends to deal a hand of cards.
 *
 * `ask` absent means "use whatever the session already has, and failing that
 * the trip's taste", which is the path the trip page takes when it skips the
 * intent screen. `sessionId` absent means "resume the active session for this
 * day if there is one, otherwise start one": the client is allowed not to know
 * which, and the server settles it.
 */
export const suggestRequestSchema = z.object({
  tripId: z.string().min(1).max(80),
  date: DATE,
  ask: z.string().max(600).optional(),
  sessionId: z.string().min(1).max(80).optional(),
});

/**
 * What the client sends to sequence the picks into a day.
 *
 * `sessionId` is required here, unlike suggest, because the picks are only
 * meaningful against the hand they were dealt from. `lockedOrder` re-times the
 * day the user dragged into shape instead of resequencing it.
 */
export const arrangeRequestSchema = z.object({
  tripId: z.string().min(1).max(80),
  date: DATE,
  sessionId: z.string().min(1).max(80),
  placeIds: z.array(z.string().min(1).max(200)).min(1).max(12),
  lockedOrder: z.boolean().optional(),
});

export type SuggestRequest = z.infer<typeof suggestRequestSchema>;
export type ArrangeRequest = z.infer<typeof arrangeRequestSchema>;

/**
 * What the client sends to end a session.
 *
 * `placeIds` is here rather than on an endpoint of its own because picking is
 * the one piece of session state the server never sees otherwise: the feed is
 * rendered from stored cards and the checks are tapped on the device. Without
 * it, closing the app after picking two places would resume to a session that
 * remembers the hand and none of the choices.
 */
export const patchSessionSchema = z
  .object({
    sessionId: z.string().min(1).max(80),
    status: z.enum(['abandoned', 'completed']).optional(),
    placeIds: z.array(z.string().min(1).max(200)).max(12).optional(),
  })
  .refine((value) => value.status !== undefined || value.placeIds !== undefined, {
    message: 'no fields to update',
  });

export type PatchSessionRequest = z.infer<typeof patchSessionSchema>;
