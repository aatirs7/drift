# Trip taste migration, for the coordinator to run

Creation stage three asks "What kind of trip?" and stores the answer on the
trip. That is one nullable column, added by this branch to
`api/src/db/schema.ts` without running `drizzle-kit push`, for the reason
given in `README-planner.md`: the branch does not own the database, and a
schema change that lands before the code that reads it is how a deploy breaks.

Run this once, against the direct (unpooled) endpoint, before merging.

```sql
ALTER TABLE "trips" ADD COLUMN "taste" text;
```

## Why it is nullable and why there is no backfill

Every trip that already exists was created before the question was asked, and
there is no honest value to invent for them. Null means "never asked", which
is exactly true, and the planner treats it the same way it treats an empty
answer: it plans without it. A default of `''` would have made "has a taste"
two questions instead of one, so the create route stores an empty answer as
null rather than as an empty string.

It is deliberately free text with no enum, no parsing and no matching. The
column's only reader is the prompt builder, which sends it to the model as
written.

## Ordering against the planner v3 migration

This is independent of `README-plan-session-state.md` and can run before or
after it. It is the only schema change the first release needs.

## Re-running

`ADD COLUMN` fails if the column exists, which is the wanted behaviour for a
one time migration. Use `ADD COLUMN IF NOT EXISTS` when setting up a fresh
branch database.
