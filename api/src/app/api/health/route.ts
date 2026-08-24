import { sql } from 'drizzle-orm';

import { db } from '@/db/client';
import { ok, serverError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Unauthenticated on purpose, so uptime checks do not need the key. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return ok({ status: 'ok', database: 'reachable' });
  } catch (error) {
    return serverError(error);
  }
}
