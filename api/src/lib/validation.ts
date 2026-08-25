import { z } from 'zod';

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
// Time is optional on an item, and an empty string is how that is recorded.
// The column stays not null so reads never have to test for null.
const TIME = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, 'expected HH:MM or an empty string');

export const itemTypes = ['flight', 'train', 'hotel', 'food', 'activity', 'other'] as const;

/** Provenance. See itemSourceEnum in src/db/schema.ts. */
export const itemSources = ['manual', 'parsed', 'suggested'] as const;

export const createTripSchema = z
  .object({
    city: z.string().min(1).max(120),
    country: z.string().min(1).max(120),
    startDate: DATE,
    endDate: DATE,
    // The traveller's own words about the trip, from creation stage three.
    // Free text, never parsed, and absent is an ordinary answer.
    taste: z.string().max(600).optional(),
    heroImageUrl: z.string().url().optional(),
  })
  .refine((value) => value.startDate <= value.endDate, {
    message: 'endDate must not be before startDate',
    path: ['endDate'],
  });

export const updateTripSchema = z
  .object({
    city: z.string().min(1).max(120).optional(),
    country: z.string().min(1).max(120).optional(),
    startDate: DATE.optional(),
    endDate: DATE.optional(),
    // Nullable so the trip's taste can be cleared, not only rewritten.
    taste: z.string().max(600).nullable().optional(),
    // Setting this marks the hero as custom, so the fetcher leaves it alone.
    heroImageUrl: z.string().url().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'no fields to update' });

/** Types that move you from one place to another, and so carry transit fields. */
export const transitTypes = ['flight', 'train'] as const;

function isTransit(type: (typeof itemTypes)[number]): boolean {
  return (transitTypes as readonly string[]).includes(type);
}

/**
 * The structured half of an item. See ItemMeta in src/db/schema.ts.
 *
 * Strict, so a typo in a key is a 400 rather than a field that silently never
 * reads back. Every field is optional, because structure is something a user
 * adds when they have it, not a form they have to complete.
 */
export const itemMetaSchema = z
  .object({
    from: z.string().max(120).optional(),
    to: z.string().max(120).optional(),
    code: z.string().max(40).optional(),
    depTime: TIME.optional(),
    arrTime: TIME.optional(),
    address: z.string().max(300).optional(),
    confirmation: z.string().max(120).optional(),
  })
  .strict();

/** Transit fields on a hotel are meaningless, so they are rejected outright. */
const TRANSIT_ONLY = ['from', 'to', 'code', 'depTime', 'arrTime'] as const;

export type ItemMetaInput = z.infer<typeof itemMetaSchema>;

/**
 * The first transit field that does not belong on this type, or null.
 *
 * Exported because a PATCH can change meta without restating the type, so the
 * route has to run the same check once it knows the type from the stored row.
 */
export function offendingTransitField(
  type: (typeof itemTypes)[number],
  meta: ItemMetaInput | null | undefined
): string | null {
  if (!meta || isTransit(type)) return null;
  return TRANSIT_ONLY.find((field) => meta[field] !== undefined) ?? null;
}

function checkMetaAgainstType(
  value: { type?: (typeof itemTypes)[number]; meta?: z.infer<typeof itemMetaSchema> | null },
  ctx: z.RefinementCtx
) {
  const { type, meta } = value;
  if (!type || !meta) return;
  if (isTransit(type)) return;

  for (const field of TRANSIT_ONLY) {
    if (meta[field] !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['meta', field],
        message: `${field} belongs to a flight or a train, not a ${type}`,
      });
    }
  }
}

// Kept as a plain object so both the create and the update schema can be built
// from it. Refinements have to be applied last, since a refined schema can no
// longer be made partial.
const itemFields = z.object({
  date: DATE,
  time: TIME,
  type: z.enum(itemTypes),
  title: z.string().min(1).max(200),
  subtitle: z.string().max(300).optional(),
  sortOrder: z.number().int().min(0).optional(),
  meta: itemMetaSchema.nullable().optional(),
  placeId: z.string().max(200).nullable().optional(),
  source: z.enum(itemSources).optional(),
});

export const createItemSchema = itemFields.superRefine(checkMetaAgainstType);

/**
 * A PATCH may change meta without restating the type, and the type it has to
 * be checked against is then the one already in the database. The route
 * re-checks that pairing after it loads the row; this only catches the case
 * where both arrive together.
 */
export const updateItemSchema = itemFields
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'no fields to update' })
  .superRefine(checkMetaAgainstType);

/**
 * What a document may be. PDFs and images only, matching the token the upload
 * route hands out, so a file that could not have been uploaded cannot be
 * recorded either.
 */
export const DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
  'image/webp',
] as const;

/** 20 MB. Enforced on the token, and again here on the row. */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

export const createDocumentSchema = z.object({
  title: z.string().min(1).max(200),
  subtitle: z.string().max(300).optional(),
  fileUrl: z.string().url().optional(),
  fileType: z.enum(DOCUMENT_MIME_TYPES).optional(),
  fileSize: z.number().int().min(0).max(MAX_DOCUMENT_BYTES).optional(),
});

/** What the app sends to ask for a presigned upload URL. */
export const uploadUrlSchema = z.object({
  tripId: z.string().min(1).max(80),
  filename: z.string().min(1).max(200),
  contentType: z.enum(DOCUMENT_MIME_TYPES),
  size: z.number().int().min(1).max(MAX_DOCUMENT_BYTES),
});

export const updateDocumentSchema = createDocumentSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'no fields to update' });
