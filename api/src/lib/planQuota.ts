import { sql } from 'drizzle-orm';

import { db } from '@/db/client';
import { planQuota } from '@/db/schema';

import { newId } from './ids';

/**
 * How many planning sessions an owner may start in a day.
 *
 * One session is a model conversation plus 15 to 30 place lookups, so this is
 * the only tap in the app that can cost real money. Ten is generous for
 * planning an actual trip and useless for burning a budget.
 */
export const PLAN_SESSIONS_PER_DAY = 10;

export type QuotaVerdict = {
  allowed: boolean;
  /** Sessions started today, including this one when it was allowed. */
  used: number;
  limit: number;
};

/** Today in UTC. A quota window is about spend, not about a wall clock. */
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Claims one planning session for an owner, or refuses.
 *
 * Same table pattern as trip_weather: unique natural key, upsert in place. The
 * conditional update is what makes the claim atomic. Two requests arriving
 * together cannot both read nine and both write ten, because the increment and
 * the limit test are one statement, and the request that loses gets no row
 * back.
 *
 * A database failure allows the session. The quota exists to stop runaway
 * spend, not to be a gate on the feature, and refusing to plan because a
 * counter could not be written is the worse of the two failures.
 */
export async function claimPlanSession(userId: string): Promise<QuotaVerdict> {
  const day = today();

  try {
    const rows = await db
      .insert(planQuota)
      .values({ id: newId('pq'), userId, day, sessions: 1, fetchedAt: new Date() })
      .onConflictDoUpdate({
        target: [planQuota.userId, planQuota.day],
        set: { sessions: sql`${planQuota.sessions} + 1`, fetchedAt: new Date() },
        setWhere: sql`${planQuota.sessions} < ${PLAN_SESSIONS_PER_DAY}`,
      })
      .returning({ sessions: planQuota.sessions });

    const claimed = rows[0];
    // No row back means the conflicting row existed and failed the limit test,
    // which is the only way this statement declines to write.
    if (!claimed) return { allowed: false, used: PLAN_SESSIONS_PER_DAY, limit: PLAN_SESSIONS_PER_DAY };

    return { allowed: true, used: claimed.sessions, limit: PLAN_SESSIONS_PER_DAY };
  } catch (error) {
    console.error('[drift-api] plan quota claim failed', error);
    return { allowed: true, used: 0, limit: PLAN_SESSIONS_PER_DAY };
  }
}
