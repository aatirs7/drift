import { z } from 'zod';

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
// Time is optional on an item, and an empty string is how that is recorded.
// The column stays not null so reads never have to test for null.
const TIME = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, 'expected HH:MM or an empty string');

export const itemTypes = ['flight', 'train', 'hotel', 'food', 'activity', 'other'] as const;

export const createTripSchema = z
  .object({
    city: z.string().min(1).max(120),
    country: z.string().min(1).max(120),
    startDate: DATE,
    endDate: DATE,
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
    // Setting this marks the hero as custom, so the fetcher leaves it alone.
    heroImageUrl: z.string().url().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'no fields to update' });

export const createItemSchema = z.object({
  date: DATE,
  time: TIME,
  type: z.enum(itemTypes),
  title: z.string().min(1).max(200),
  subtitle: z.string().max(300).optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const updateItemSchema = createItemSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'no fields to update' });

export const createDocumentSchema = z.object({
  title: z.string().min(1).max(200),
  subtitle: z.string().max(300).optional(),
  fileUrl: z.string().url().optional(),
});

export const updateDocumentSchema = createDocumentSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'no fields to update' });
