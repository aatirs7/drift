# Planner migration, for the coordinator to run

Phase 5 adds two tables and changes nothing that already exists. This branch
defines them in `api/src/db/schema.ts` and deliberately did not run
`drizzle-kit push`: the branch does not own the database, and a schema change
that lands before the code that reads it is how a deploy breaks.

Run this once, against the direct (unpooled) endpoint, before merging the
planner. Both statements are additive and neither touches an existing table, so
running them early is safe and running them twice is not (see the note at the
end).

The SQL below is exactly what `drizzle-kit generate` emits for the two new
tables, copied out of a generated migration so it matches what a later
`drizzle-kit push` would expect to find.

```sql
CREATE TABLE "place_search_cache" (
	"id" text PRIMARY KEY NOT NULL,
	"destination" text NOT NULL,
	"category" text NOT NULL,
	"results" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "plan_quota" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"sessions" integer DEFAULT 0 NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX "place_search_cache_dest_category_idx" ON "place_search_cache" USING btree ("destination","category");

CREATE UNIQUE INDEX "plan_quota_user_day_idx" ON "plan_quota" USING btree ("user_id","day");
```

## Why the unique indexes matter

They are not tidiness. Both tables are written with `onConflictDoUpdate`
against exactly these keys, which is the same pattern `trip_weather` uses:

- `place_search_cache` upserts one row per (destination, category), so the
  cache stays one row per pair instead of growing a row per search.
- `plan_quota` upserts one row per (user, day) and increments it conditionally,
  which is what makes the ten sessions a day limit atomic. Without the index
  the conflict target does not exist and every claim fails.

## Environment

Two new server side variables, both already in Vercel and in `api/.env.local`:

- `ANTHROPIC_API_KEY`, the planner's model access. Never `EXPO_PUBLIC_`.
- `ANTHROPIC_MODEL`, optional, defaults to `claude-opus-5`.

One optional variable with a working default:

- `PLACES_PROVIDER`, currently only `stub`. Unset behaves as `stub`.

## Re-running

`CREATE TABLE` and `CREATE UNIQUE INDEX` both fail if the object already
exists, which is the desired behaviour for a one time migration: a second run
should complain rather than quietly do nothing. If you need it to be idempotent
(for example while setting up a fresh branch database), add `IF NOT EXISTS` to
all four statements.
