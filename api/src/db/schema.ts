import { relations, sql } from 'drizzle-orm';
import {
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

// Derived and never stored: trip status (past, current, upcoming), day counts,
// countdowns. Those come from the dates below, in the client and in
// src/lib/trips.ts on the mobile side.
//
// THE TIMEZONE RULE
//
// Every item time and date in Drift is destination-local and stored naive. No
// timezone conversion is ever applied to a stored or displayed value. "15:19"
// on a Kyoto trip means 15:19 in Kyoto, whether it is read in Kyoto, in
// Virginia, or in the air between them.
//
// `trips.timezone` exists only so the app can work out when a destination-local
// wall clock time falls in real time, which scheduling a notification or a Live
// Activity needs and displaying a time never does. Using it to convert anything
// on its way to the screen is a bug, and it is the specific bug this comment
// exists to prevent.

export const itemTypeEnum = pgEnum('item_type', [
  'flight',
  'train',
  'hotel',
  'food',
  'activity',
  'other',
]);

/**
 * The structured fields an item may carry, on top of its title and subtitle.
 *
 * Every field is optional: a structured item is an item the user chose to tell
 * us more about, never a form they are forced to fill in. Times here are
 * destination-local and naive, per THE TIMEZONE RULE above.
 */
export type ItemMeta = {
  /** Transit only. Origin and destination, for example CPH and KIX. */
  from?: string;
  to?: string;
  /** Transit only. Flight or service number, for example SK983. */
  code?: string;
  /**
   * Transit only. Departure and arrival.
   *
   * `depTime` is distinct from the item's `time`, which is only what the
   * itinerary sorts and displays by. They are usually equal, and the
   * departure notification deliberately reads this one, because an item whose
   * `time` was set to a check in reminder still departs when it departs.
   */
  depTime?: string;
  arrTime?: string;
  /** Anything with a place. What Maps handoff opens. */
  address?: string;
  /** Booking reference, shown as is. */
  confirmation?: string;
};

/**
 * Where an item came from.
 *
 * `manual` is someone typing it in, `parsed` is extracted from a pasted
 * confirmation, `suggested` is proposed by the planner and accepted. It is
 * provenance only: once a row exists all three behave identically, and nothing
 * in the app may treat a suggested item as second class.
 */
export const itemSourceEnum = pgEnum('item_source', ['manual', 'parsed', 'suggested']);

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

    // IANA zone for the destination, for example Asia/Tokyo. Resolved once at
    // creation and never recomputed, because a trip's destination does not
    // move. Read THE TIMEZONE RULE above before using this for anything.
    // Nullable because geocoding can fail, and a trip without a zone is still a
    // valid trip: it just falls back to device local for scheduling.
    timezone: text('timezone'),
    // Resolved in the same geocode as the timezone, and used only by the
    // weather forecast. Storing them means the forecast never has to geocode.
    latitude: real('latitude'),
    longitude: real('longitude'),

    /**
     * The traveller's own words about this trip.
     *
     * "first time in Japan, food obsessed, one slow day". Captured at creation
     * and sent as context with every planning call for the trip, so the
     * planner starts from what this person wants rather than from what a city
     * is famous for.
     *
     * Nullable and free text on purpose. It is never parsed, matched or
     * enumerated: it goes to the model as written, and a trip with nothing
     * here simply plans without it. A per-day ask layers on top of this rather
     * than replacing it, and the day ask is weighted higher.
     */
    taste: text('taste'),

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

    // The structured half of an item. `subtitle` stays the free text line a
    // user can always fall back to, and this carries the fields the app can
    // actually reason about: a departure time to schedule against, an origin
    // and destination to render as "CPH > KIX", an address to hand to Maps.
    //
    // One jsonb column rather than a column per field because the useful
    // fields differ per type and most are absent on most rows. What may go in
    // it is not open ended: itemMetaSchema in src/lib/validation.ts is the
    // authority, and it rejects unknown keys and fields that do not belong to
    // the item's type.
    //
    // Every time in here is destination-local and naive, exactly like `time`.
    meta: jsonb('meta').$type<ItemMeta>(),
    // From the planner, later. Present now so Maps handoff has somewhere to
    // read a real place from instead of guessing at an address string.
    placeId: text('place_id'),
    // Provenance, not behaviour. Defaulted so every existing row is manual
    // without a backfill.
    source: itemSourceEnum('source').notNull().default('manual'),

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
    // The blob URL. Null only for a row that predates attachments.
    fileUrl: text('file_url'),
    // Mime type and byte size, both as reported by the upload. They are what
    // lets the row say "PDF, 2.4 MB" without fetching the file, and the mime
    // type is what the preview hands to the system viewer.
    fileType: text('file_type'),
    fileSize: integer('file_size'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('documents_trip_idx').on(table.tripId)]
);

/**
 * Cached daily forecast, one row per trip per day.
 *
 * Cached because a forecast is the same for every reader and changes slowly,
 * while Open-Meteo is a courtesy of a free tier. `fetchedAt` drives a six hour
 * staleness check; rows are replaced in place rather than accumulating.
 *
 * Temperature is always Celsius here. Fahrenheit is a display concern and is
 * converted on the device from its own locale, never stored.
 */
export const tripWeather = pgTable(
  'trip_weather',
  {
    id: text('id').primaryKey(),
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    tempC: real('temp_c').notNull(),
    /** WMO weather interpretation code, as returned by Open-Meteo. */
    code: integer('code').notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('trip_weather_trip_date_idx').on(table.tripId, table.date)]
);

/**
 * Cached place searches, one row per destination per category.
 *
 * Same shape as trip_weather above: a unique index on the natural key, a
 * fetchedAt for staleness, and rows replaced in place rather than piling up.
 * Postgres rather than unstable_cache because this one has to survive a
 * deploy: a places provider is metered per call, and a redeploy that emptied
 * the cache would quietly re-buy every search the app had already paid for.
 *
 * The key is deliberately (destination, category) and not the query text. The
 * pool of good food places in Kyoto is what repeats between sessions, while
 * the exact wording the model reaches for does not, and keying on the wording
 * would give a cache that almost never hits.
 *
 * `results` holds what the provider returned, and the placeId is the only
 * field in it the app treats as durable. Google's terms permit storing the id
 * and restrict most of the rest, so when a real provider is chosen, check its
 * terms and trim this payload to what they allow. The cache is a cost device:
 * it can hold less and still work.
 */
export const placeSearchCache = pgTable(
  'place_search_cache',
  {
    id: text('id').primaryKey(),
    /** As the trip stores it, for example "Kyoto, Japan". Folded lowercase. */
    destination: text('destination').notNull(),
    /** A PlaceCategory. See src/lib/places.ts. */
    category: text('category').notNull(),
    results: jsonb('results').$type<CachedPlace[]>().notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('place_search_cache_dest_category_idx').on(table.destination, table.category),
  ]
);

/**
 * One cached candidate. Mirrors PlaceCandidate in src/lib/places.ts.
 *
 * The fields v3 added are optional here and nowhere else. A row written before
 * this change has none of them, and a cache that threw on its own older rows
 * would be worse than one that serves a card with an empty area for a day.
 */
export type CachedPlace = {
  placeId: string;
  name: string;
  address: string;
  category: string;
  rating: number | null;
  hours: string | null;
  area?: string;
  ratingCount?: number | null;
  priceLevel?: number | null;
  photoRef?: string | null;
  /**
   * Optional so a pool cached before these existed still reads back.
   *
   * They are what let a cached candidate be verified and paced without a
   * separately billed lookup, which is the whole reason the pool is worth
   * keeping warm.
   */
  hoursByDay?: (string | null)[];
  latitude?: number | null;
  longitude?: number | null;
};

/**
 * Landmarks we own, rather than rent.
 *
 * Everything the planner shows for a place normally comes from Google and may
 * not be stored: the terms permit keeping the place id and almost nothing
 * else, so a name, a photograph and a set of hours are fetched for the moment
 * they are on screen and then forgotten. That is the right trade for a
 * restaurant, whose details change and whose photographs are the owner's.
 *
 * A landmark is different in two ways. It does not change, and Wikidata and
 * Wikimedia Commons publish it under licences that explicitly allow storage
 * and redistribution with attribution. So the famous half of a city can be
 * held here permanently: no lookup, no per request cost, no caching question,
 * and a photograph that is genuinely of the thing.
 *
 * The licence and attribution columns are not bookkeeping. They are the terms
 * on which the row is allowed to exist, and whatever shows the photograph has
 * to show them too.
 */
export const seededPlaces = pgTable(
  'seeded_places',
  {
    id: text('id').primaryKey(),
    /** Wikidata item, for example Q123. The natural key, and never reused. */
    wikidataId: text('wikidata_id').notNull(),
    /** Folded city and country, matching how a trip stores its destination. */
    destination: text('destination').notNull(),
    name: text('name').notNull(),
    /** One of the app's place categories. See src/lib/places.ts. */
    category: text('category').notNull(),
    /** Neighbourhood or district, for the card's meta line. Often empty. */
    area: text('area').notNull().default(''),
    latitude: real('latitude'),
    longitude: real('longitude'),
    /** Written in the app's voice at seed time, from Wikidata facts. */
    description: text('description').notNull().default(''),
    photoUrl: text('photo_url'),
    photoLicense: text('photo_license'),
    photoAttribution: text('photo_attribution'),
    /** The Commons file page, so a credit can link back to the source. */
    photoSourceUrl: text('photo_source_url'),
    /**
     * How many Wikipedias have an article about it, which is the closest
     * thing to an honest notability ranking that does not need a model.
     */
    sitelinks: integer('sitelinks').notNull().default(0),
    /**
     * The Google place id, once one has been matched to this landmark.
     *
     * Null until then. It is what lets a seeded card still have its opening
     * hours checked at deal time, which is the one fact here that goes stale
     * and the one the product promises.
     */
    placeId: text('place_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('seeded_places_wikidata_idx').on(table.wikidataId),
    index('seeded_places_destination_idx').on(table.destination, table.sitelinks),
  ]
);

export type SeededPlace = typeof seededPlaces.$inferSelect;
export type NewSeededPlace = typeof seededPlaces.$inferInsert;

/**
 * Planning sessions started, per owner per day.
 *
 * A planning session is one model conversation plus 15 to 30 tool calls, so it
 * is the most expensive thing a tap can start in this app. Ten a day.
 *
 * `userId` is `ownerId()`, which today returns one constant for everybody, so
 * today this is a single global bucket. Keying it on the owner anyway is what
 * makes it per user for free the moment Clerk lands, with no migration and no
 * second look at this table. No foreign key, because the bucket should not
 * disappear when a user row does.
 *
 * The day is the destination's date where that matters least, so it is plain
 * UTC: a quota window is about spend, not about a traveller's wall clock.
 */
export const planQuota = pgTable(
  'plan_quota',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    sessions: integer('sessions').notNull().default(0),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('plan_quota_user_day_idx').on(table.userId, table.day)]
);

/**
 * What one call to the model cost.
 *
 * Written once per call, after the run, whether it succeeded or not. It exists
 * because a model choice made without measurement is a guess, and this
 * workload's cost is dominated by tool call round trips rather than by the
 * plan itself, which is not obvious from the outside.
 *
 * No prompt text and no plan content: this is a meter, not a log.
 *
 * It was called `plan_sessions` in v2, when one tap was one call and the two
 * words meant the same thing. In v3 a session is a resumable piece of state
 * that outlives the app being closed and can cost several calls (a hand, a
 * re-ask, an arrange), so the meter is `plan_calls` and `plan_sessions` below
 * is the session itself. The rename preserves every existing row: an old row
 * is one suggest-shaped call with no session, which is exactly what it was.
 */
export const planCalls = pgTable(
  'plan_calls',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    tripId: text('trip_id').notNull(),
    /** The session this call belonged to. Null on rows written before v3. */
    sessionId: text('session_id'),
    /** 'suggest' or 'arrange'. See planPhases in src/lib/planBlocks.ts. */
    phase: text('phase'),
    model: text('model').notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    /** Cached reads are billed differently, so they are counted separately. */
    cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
    toolCalls: integer('tool_calls').notNull().default(0),
    turns: integer('turns').notNull().default(0),
    /** Blocks that passed the gate, and blocks it dropped. The gate's yield. */
    cardsForwarded: integer('cards_forwarded').notNull().default(0),
    cardsDropped: integer('cards_dropped').notNull().default(0),
    durationMs: integer('duration_ms').notNull().default(0),
    outcome: text('outcome').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('plan_calls_user_created_idx').on(table.userId, table.createdAt)]
);

/**
 * One pick, as the session remembers it. Mirrors PlanPick in the app's copy.
 *
 * The name and the photo reference are carried rather than refetched because
 * the resume card has to draw at first paint, and a resume that had to call a
 * metered provider to render a thumbnail would not be the free operation the
 * spec promises.
 */
export type PlanPick = {
  placeId: string;
  name: string;
  photoRef: string | null;
};

/**
 * An in-progress plan for one day.
 *
 * The session is what makes closing the planner safe. Picks and the ask live
 * here, so leaving at any stage loses nothing and resuming costs no model
 * call. Nothing here is itinerary: abandoning a session writes nothing to
 * trip_items, ever, and confirming is what turns picks into rows.
 *
 * `cards` is the last hand dealt, stored whole so a resume re-renders the feed
 * from Postgres instead of paying for it again. It holds what the suggestion
 * card block holds and nothing more, which is placeId plus the text the model
 * wrote. There is no provider payload in it beyond the id and a photo
 * reference, per the caching terms note on place_search_cache.
 *
 * One active session per (trip, date), enforced by a partial unique index so
 * the constraint applies to active rows only. A completed or abandoned session
 * stays as history and must not stop the day being planned again.
 */
export const planSessions = pgTable(
  'plan_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    /** The day being planned. Destination-local and naive, like every date. */
    date: date('date', { mode: 'string' }).notNull(),
    status: text('status').notNull().default('active'),
    /** The effective ask: the trip's taste, or this day's override of it. */
    ask: text('ask').notNull().default(''),
    picks: jsonb('picks').$type<PlanPick[]>().notNull().default([]),
    cards: jsonb('cards').$type<PlanSessionCard[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('plan_sessions_trip_date_idx').on(table.tripId, table.date),
    // Partial, and that is the whole point. See the table comment.
    uniqueIndex('plan_sessions_active_trip_date_idx')
      .on(table.tripId, table.date)
      .where(sql`${table.status} = 'active'`),
  ]
);

/** One dealt card, exactly as it was streamed. See SuggestionCardBlock. */
export type PlanSessionCard = {
  id: string;
  placeId: string;
  name: string;
  description: string;
  area: string;
  opensAt: string | null;
  photoRef: string | null;
};

export const usersRelations = relations(users, ({ many }) => ({
  trips: many(trips),
}));

export const tripsRelations = relations(trips, ({ one, many }) => ({
  user: one(users, { fields: [trips.userId], references: [users.id] }),
  items: many(tripItems),
  documents: many(documents),
  weather: many(tripWeather),
}));

export const tripWeatherRelations = relations(tripWeather, ({ one }) => ({
  trip: one(trips, { fields: [tripWeather.tripId], references: [trips.id] }),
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
export type TripWeather = typeof tripWeather.$inferSelect;
export type NewTripWeather = typeof tripWeather.$inferInsert;
export type PlaceSearchCache = typeof placeSearchCache.$inferSelect;
export type NewPlaceSearchCache = typeof placeSearchCache.$inferInsert;
export type PlanQuota = typeof planQuota.$inferSelect;
export type NewPlanQuota = typeof planQuota.$inferInsert;
export type PlanCall = typeof planCalls.$inferSelect;
export type NewPlanCall = typeof planCalls.$inferInsert;
export type PlanSession = typeof planSessions.$inferSelect;
export type NewPlanSession = typeof planSessions.$inferInsert;
