import { and, count, eq, gte, sql } from 'drizzle-orm';

import { db } from '@/db/client';
import { planQuota } from '@/db/schema';

/**
 * Whether this person may start a planning session, and whether we can afford
 * to let them.
 *
 * Three separate questions that all end in the same place, deliberately kept
 * apart because they fail for different reasons and one day will have
 * different answers:
 *
 * 1. Are they entitled to the planner at all? Today everyone is. Drift ships
 *    free with caps, so this returns true for every caller and exists as the
 *    seam rather than as a feature. When a subscription lands it is the only
 *    function that changes, and it changes here on the server, never on the
 *    client. A client that decides its own entitlement is a client that can be
 *    edited into deciding differently.
 *
 * 2. Have they had their share? A daily cap was already enforced. A monthly
 *    one is added because thirty days of a daily cap is not a bound anyone
 *    would choose on purpose.
 *
 * 3. Can everyone together still be afforded? This is the one that matters on
 *    the day the app is mentioned somewhere large. Without it, a good week is
 *    indistinguishable from an incident, and the difference arrives as a bill.
 *
 * Every refusal is a calm note in the feed, never an error. Nobody exceeding a
 * cap has done anything wrong.
 */

/** Per person, per UTC day. Enforced atomically in planQuota.ts. */
export const PLAN_SESSIONS_PER_DAY = 10;

/**
 * Per person, per rolling thirty days.
 *
 * Thirty times the daily cap would be three hundred, which is not a limit. A
 * heavy traveller plans a fortnight of days and re-asks a few, so this is
 * generous for real use and firm against a loop.
 */
export const PLAN_SESSIONS_PER_MONTH = 60;

/**
 * Everyone together, per UTC day.
 *
 * The number to change when the app is more popular or the budget is larger.
 * At roughly a quarter of a dollar for a cold session this is a ceiling of
 * about a hundred and twenty five dollars a day, which is a number to be
 * unhappy about rather than frightened of. Read from the environment so it can
 * be raised in a minute without a deploy, which is what it is for.
 */
export function globalDailyCeiling(): number {
  const raw = Number(process.env.PLAN_GLOBAL_DAILY_CEILING);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 500;
}

/**
 * Owners the caps do not apply to.
 *
 * The person building the thing has to be able to use it more than ten times
 * in a day, and being stopped by your own limiter while testing it is not a
 * useful safety property. Read from the environment so the list is not a
 * deploy, and defaulting to the owner account so a fresh environment still
 * lets whoever set it up work.
 *
 * It skips the caps and nothing else: sessions still meter, so what they cost
 * is still measured, which is the whole reason the meter exists.
 */
function unmeteredOwners(): Set<string> {
  const raw = process.env.PLAN_UNMETERED_OWNERS?.trim();
  const listed = raw ? raw.split(',').map((owner) => owner.trim()).filter(Boolean) : [];
  return new Set(listed.length > 0 ? listed : ['drift-owner']);
}

export function isUnmetered(userId: string): boolean {
  return unmeteredOwners().has(userId);
}

export type Refusal = { allowed: false; note: string };
export type Allowance = { allowed: true };
export type Verdict = Allowance | Refusal;

const ALLOWED: Allowance = { allowed: true };

/**
 * Whether this owner is entitled to the planner.
 *
 * Always yes, for now, and that is a decision rather than an oversight: the
 * planner is free with caps until there is evidence anyone wants to pay for
 * it, and a paywall on an unproven feature suppresses the only signal worth
 * having. Flipping to metered is a change to this function and a subscription
 * check, and nothing above it needs to know.
 */
export async function isEntitled(_userId: string): Promise<boolean> {
  return true;
}

/**
 * The checks that can be answered before a session is claimed.
 *
 * Deliberately separate from claimPlanSession, which is the atomic daily
 * increment. These are read only, so they cost a session nothing when they
 * pass and cannot leave a counter incremented for a session that never ran.
 */
export async function checkAllowance(userId: string): Promise<Verdict> {
  if (isUnmetered(userId)) return ALLOWED;

  if (!(await isEntitled(userId))) {
    return { allowed: false, note: 'Planning is not included on this account.' };
  }

  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const [monthly] = await db
      .select({ used: sql<number>`coalesce(sum(${planQuota.sessions}), 0)::int` })
      .from(planQuota)
      .where(and(eq(planQuota.userId, userId), gte(planQuota.day, since)));

    if ((monthly?.used ?? 0) >= PLAN_SESSIONS_PER_MONTH) {
      return {
        allowed: false,
        note: `That is ${PLAN_SESSIONS_PER_MONTH} planning sessions this month. More next month.`,
      };
    }

    const today = new Date().toISOString().slice(0, 10);
    const [global] = await db
      .select({ used: sql<number>`coalesce(sum(${planQuota.sessions}), 0)::int` })
      .from(planQuota)
      .where(eq(planQuota.day, today));

    if ((global?.used ?? 0) >= globalDailyCeiling()) {
      return { allowed: false, note: 'Planning is busy today. Try again tomorrow.' };
    }
  } catch (error) {
    // Fails open, like the daily quota does. A counter that cannot be read is
    // a reason to let someone plan their holiday, not to stop them.
    console.error('[drift-api] allowance check failed', error);
    return ALLOWED;
  }

  return ALLOWED;
}
