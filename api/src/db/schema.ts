import { relations } from 'drizzle-orm';
import {
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

// Derived and never stored: trip status (past, current, upcoming), day counts,
// countdowns. Those come from the dates below, in the client and in
// src/lib/trips.ts on the mobile side.

export const itemTypeEnum = pgEnum('item_type', [
  'flight',
  'train',
  'hotel',
  'food',
  'activity',
  'other',
]);

export const users = pgTable('users', {
  // Clerk user id once Clerk lands. Until then, a single seeded owner.
  id: text('id').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const trips = pgTable(
  'trips',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    city: text('city').notNull(),
    country: text('country').notNull(),
    // Plain YYYY-MM-DD. Mode string keeps them free of timezone drift end to
    // end, matching how the mobile app compares them.
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),

    heroImageUrl: text('hero_image_url'),
    // Unsplash requires the photographer and Unsplash both be credited and
    // linked wherever the photo appears, so the attribution travels with the
    // URL rather than being refetched.
    heroPhotoId: text('hero_photo_id'),
    heroAuthorName: text('hero_author_name'),
    heroAuthorUrl: text('hero_author_url'),
    // Set when the user picks their own photo, which stops the fetcher from
    // overwriting it.
    heroIsCustom: integer('hero_is_custom').notNull().default(0),

    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('trips_user_start_idx').on(table.userId, table.startDate)]
);

export const tripItems = pgTable(
  'trip_items',
  {
    id: text('id').primaryKey(),
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    // 24 hour HH:MM. Stored as text so it round trips byte for byte.
    time: varchar('time', { length: 5 }).notNull(),
    type: itemTypeEnum('type').notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('trip_items_trip_date_idx').on(table.tripId, table.date, table.time)]
);

export const documents = pgTable(
  'documents',
  {
    id: text('id').primaryKey(),
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    subtitle: text('subtitle').notNull().default(''),
    fileUrl: text('file_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('documents_trip_idx').on(table.tripId)]
);

export const usersRelations = relations(users, ({ many }) => ({
  trips: many(trips),
}));

export const tripsRelations = relations(trips, ({ one, many }) => ({
  user: one(users, { fields: [trips.userId], references: [users.id] }),
  items: many(tripItems),
  documents: many(documents),
}));

export const tripItemsRelations = relations(tripItems, ({ one }) => ({
  trip: one(trips, { fields: [tripItems.tripId], references: [trips.id] }),
}));

export const documentsRelations = relations(documents, ({ one }) => ({
  trip: one(trips, { fields: [documents.tripId], references: [trips.id] }),
}));

export type Trip = typeof trips.$inferSelect;
export type NewTrip = typeof trips.$inferInsert;
export type TripItem = typeof tripItems.$inferSelect;
export type NewTripItem = typeof tripItems.$inferInsert;
export type Document = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;
