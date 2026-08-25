# Planner v3 migration, for the coordinator to run

Planner v3 adds one column to `trips`, renames the cost meter table, and adds
the resumable plan session. This branch defines all of it in
`api/src/db/schema.ts` and deliberately did not run `drizzle-kit push`: the
branch does not own the database, and a schema change that lands before the
code that reads it is how a deploy breaks. Same convention as
`README-planner.md`.

Run this once, against the direct (unpooled) endpoint, in the order below.
Statement order matters here in a way it did not for the planner migration:
the rename has to happen before the new `plan_sessions` table can take that
name.

Deploy the v3 code and run this in the same window. Between the rename and the
deploy, the shipped API writes to a table that no longer exists, and a failed
meter write is caught and logged rather than failing a request, so the damage
is lost cost rows rather than a broken planner. Nothing user facing depends on
either table.

```sql
ALTER TABLE "trips" ADD COLUMN "taste" text;

ALTER TABLE "plan_sessions" RENAME TO "plan_calls";
ALTER INDEX "plan_sessions_user_created_idx" RENAME TO "plan_calls_user_created_idx";
ALTER TABLE "plan_calls" RENAME COLUMN "proposals_forwarded" TO "cards_forwarded";
ALTER TABLE "plan_calls" RENAME COLUMN "proposals_dropped" TO "cards_dropped";
ALTER TABLE "plan_calls" ADD COLUMN "session_id" text;
ALTER TABLE "plan_calls" ADD COLUMN "phase" text;

CREATE TABLE "plan_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"trip_id" text NOT NULL,
	"date" date NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"ask" text DEFAULT '' NOT NULL,
	"picks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cards" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "plan_sessions" ADD CONSTRAINT "plan_sessions_trip_id_trips_id_fk"
	FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;

CREATE INDEX "plan_sessions_trip_date_idx" ON "plan_sessions" USING btree ("trip_id","date");

CREATE UNIQUE INDEX "plan_sessions_active_trip_date_idx" ON "plan_sessions" USING btree ("trip_id","date") WHERE "plan_sessions"."status" = 'active';
```

## Why the meter table was renamed

In v2 one tap was one model call, so "session" and "call" were the same thing
and the table could be called either. In v3 a session is a resumable piece of
state that survives the app being closed and can cost several calls: a hand, a
re-ask, an arrange. Two different things cannot keep one name, and the word
"session" was already doing double duty inside the planner code as well.

The rename preserves every existing row rather than starting a new table,
because the point of the meter is the history: an old row is one call with no
session and no phase, which is exactly what it was. `session_id` and `phase`
are nullable for that reason and for that reason only.

## Why the unique index is partial

`plan_sessions_active_trip_date_idx` covers `(trip_id, date)` only
`WHERE status = 'active'`. That is the constraint the feature actually needs:
one plan in progress per day, and starting a plan for a day that already has
one resumes it instead of making a second.

A plain unique index would say something different and wrong, that a day can
only ever be planned once. Completed and abandoned sessions stay as history,
and a traveller who plans a day, adds it, and then plans it again must not be
blocked by a row describing what they did last week.

The write path depends on this. `startSession` inserts with
`ON CONFLICT DO NOTHING` and rereads, so without the index two taps arriving
together both create a session and the day ends up with two.

## Retention

`plan_sessions` holds the ask, the picks and the last dealt hand, which is
placeIds plus the text the model wrote about them. No provider payload beyond
the id and a photo reference, per the caching note on `place_search_cache`, and
nothing that is not needed to redraw the feed without calling the model again.

Sessions are ended by the client (completed on Add, abandoned on Discard) and
expired on read: an active session older than 14 days, or past its trip's end
date, is marked abandoned the next time anything looks at it. There is no cron,
in this or any phase, and none is needed: the only moment a stale session
matters is the moment it would be offered as a resume.

## Environment

No new variables. `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` and `PLACES_PROVIDER`
are as described in `README-planner.md`, and `PLACES_PROVIDER` is still `stub`:
Google Places is not wired, so `photoRef` is null on every card and the detail
sheet has nothing to credit.

## Re-running

Every statement here fails if it has already been applied, which is the desired
behaviour for a one time migration. If you need it idempotent while setting up
a fresh branch database, add `IF NOT EXISTS` to the `CREATE` statements and
`IF EXISTS` to the `ALTER TABLE ... RENAME` ones, and note that
`ADD COLUMN IF NOT EXISTS` is the form Postgres wants for the two meter
columns.
