import { neon } from '@neondatabase/serverless';

/**
 * Splits the planner's one table into two: a session, and a meter.
 *
 * `plan_sessions` was a write-once cost meter, one row per model call. A v3
 * session spans several calls (suggest, re-ask, arrange, re-time), so one
 * table cannot be both without losing per-call cost or duplicating session
 * state per call. The meter keeps its rows and becomes `plan_calls`; the name
 * `plan_sessions` is reused for the thing it now describes.
 *
 * Runs the statements from migrations/README-plan-session-state.md, minus the
 * trips.taste column, which migrate-taste.ts already applied.
 *
 * Run this immediately before the deploy that reads it. In the window between
 * the rename and the deploy, the live API writes meters to a table that is no
 * longer there. Those writes are caught and logged by design, so the cost is
 * some lost meter rows and nothing a user can see.
 *
 * Each statement is guarded, so a partial run can be finished by running it
 * again rather than by hand.
 */
const STEPS: { name: string; check: string; sql: string }[] = [
  {
    name: 'rename plan_sessions to plan_calls',
    check: `SELECT 1 FROM information_schema.tables WHERE table_name = 'plan_calls'`,
    sql: `ALTER TABLE "plan_sessions" RENAME TO "plan_calls"`,
  },
  {
    name: 'rename the meter index',
    check: `SELECT 1 FROM pg_indexes WHERE indexname = 'plan_calls_user_created_idx'`,
    sql: `ALTER INDEX "plan_sessions_user_created_idx" RENAME TO "plan_calls_user_created_idx"`,
  },
  {
    name: 'proposals_forwarded to cards_forwarded',
    check: `SELECT 1 FROM information_schema.columns WHERE table_name = 'plan_calls' AND column_name = 'cards_forwarded'`,
    sql: `ALTER TABLE "plan_calls" RENAME COLUMN "proposals_forwarded" TO "cards_forwarded"`,
  },
  {
    name: 'proposals_dropped to cards_dropped',
    check: `SELECT 1 FROM information_schema.columns WHERE table_name = 'plan_calls' AND column_name = 'cards_dropped'`,
    sql: `ALTER TABLE "plan_calls" RENAME COLUMN "proposals_dropped" TO "cards_dropped"`,
  },
  {
    name: 'plan_calls.session_id',
    check: `SELECT 1 FROM information_schema.columns WHERE table_name = 'plan_calls' AND column_name = 'session_id'`,
    sql: `ALTER TABLE "plan_calls" ADD COLUMN "session_id" text`,
  },
  {
    name: 'plan_calls.phase',
    check: `SELECT 1 FROM information_schema.columns WHERE table_name = 'plan_calls' AND column_name = 'phase'`,
    sql: `ALTER TABLE "plan_calls" ADD COLUMN "phase" text`,
  },
  {
    name: 'create plan_sessions',
    check: `SELECT 1 FROM information_schema.columns WHERE table_name = 'plan_sessions' AND column_name = 'picks'`,
    sql: `CREATE TABLE "plan_sessions" (
      "id" text PRIMARY KEY NOT NULL,
      "user_id" text NOT NULL,
      "trip_id" text NOT NULL REFERENCES "public"."trips"("id") ON DELETE cascade,
      "date" date NOT NULL,
      "status" text DEFAULT 'active' NOT NULL,
      "ask" text DEFAULT '' NOT NULL,
      "picks" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "cards" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    )`,
  },
  {
    name: 'plan_sessions trip and date index',
    check: `SELECT 1 FROM pg_indexes WHERE indexname = 'plan_sessions_trip_date_idx'`,
    sql: `CREATE INDEX "plan_sessions_trip_date_idx" ON "plan_sessions" ("trip_id","date")`,
  },
  {
    // The partial index is what enforces one active plan per day while still
    // letting a day be planned again after one completes. A plain unique index
    // here would make a finished day unplannable forever.
    name: 'one active session per day',
    check: `SELECT 1 FROM pg_indexes WHERE indexname = 'plan_sessions_active_trip_date_idx'`,
    sql: `CREATE UNIQUE INDEX "plan_sessions_active_trip_date_idx" ON "plan_sessions" ("trip_id","date") WHERE "status" = 'active'`,
  },
];

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL_UNPOOLED is not set');
  const sql = neon(url);

  for (const step of STEPS) {
    const done = await sql.query(step.check);
    if (done.length > 0) {
      console.log(`skip  ${step.name}`);
      continue;
    }
    await sql.query(step.sql);
    console.log(`done  ${step.name}`);
  }

  const tables = await sql.query(
    `SELECT table_name FROM information_schema.tables WHERE table_name IN ('plan_calls','plan_sessions') ORDER BY table_name`
  );
  console.log('tables now:', tables);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
