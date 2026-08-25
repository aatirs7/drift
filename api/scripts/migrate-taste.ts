import { neon } from '@neondatabase/serverless';

/**
 * Adds trips.taste, the one column creation stage three needs.
 *
 * A throwaway runner for the SQL in migrations/README-taste.md, kept because
 * this project has no migration runner and pasting DDL into a console by hand
 * is how the wrong database gets the statement. It goes to the direct endpoint
 * rather than the pooler, like drizzle.config.ts does.
 *
 * Idempotent on purpose. This one is safe to run twice, unlike the one time
 * migrations the README describes, because a half applied release is a worse
 * outcome here than a second no-op.
 */
async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL_UNPOOLED is not set');

  const sql = neon(url);

  const before = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_name = 'trips' AND column_name = 'taste'
  `;
  if (before.length > 0) {
    console.log('trips.taste already exists, nothing to do');
    return;
  }

  await sql`ALTER TABLE "trips" ADD COLUMN "taste" text`;

  const after = await sql`
    SELECT column_name, data_type, is_nullable FROM information_schema.columns
    WHERE table_name = 'trips' AND column_name = 'taste'
  `;
  console.log('added:', after);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
