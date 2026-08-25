import { and, eq, inArray } from 'drizzle-orm';

import { db } from '@/db/client';
import {
  type PlanPick,
  type PlanSession,
  type PlanSessionCard,
  planSessions,
} from '@/db/schema';

import { newId } from './ids';
import { isSessionExpired } from './planSessionAge';

/**
 * The store for a resumable plan.
 *
 * A session is the answer to "what happens when someone closes the app in the
 * middle of planning". In v2 the answer was that everything went away, which
 * was defensible when a plan was one uninterrupted sheet. In v3 the user
 * browses, opens details, picks, comes back tomorrow, and none of that may
 * cost a second model call or lose a choice.
 *
 * What it is not is an itinerary. Nothing in here is a trip_items row and
 * nothing in here ever becomes one by itself: confirming is what writes items,
 * abandoning writes nothing, ever. That separation is what makes it safe for
 * this table to hold half finished things.
 *
 * One active session per (trip, date), enforced by a partial unique index in
 * the database rather than by a read followed by a write here, because two
 * taps arriving together would both read "none".
 */

export type PlanSessionRow = PlanSession;

/** The shape the trip payload carries. Mirrors PlanSessionSummary in the app. */
export type PlanSessionSummary = {
  id: string;
  date: string;
  status: string;
  ask: string;
  picks: PlanPick[];
};

export function toSummary(row: PlanSessionRow): PlanSessionSummary {
  return { id: row.id, date: row.date, status: row.status, ask: row.ask, picks: row.picks };
}

/**
 * The active session for a day, expired ones swept on the way past.
 *
 * The sweep is here rather than in a job because this is the moment it
 * matters: an expired session must not be offered as a resume, and this is
 * what the offer is built from. See planSessionAge.ts.
 */
export async function activeSessionForDay(
  tripId: string,
  date: string,
  trip: { endDate: string }
): Promise<PlanSessionRow | null> {
  const row = await db.query.planSessions.findFirst({
    where: and(
      eq(planSessions.tripId, tripId),
      eq(planSessions.date, date),
      eq(planSessions.status, 'active')
    ),
  });
  if (!row) return null;

  if (isSessionExpired(row, trip)) {
    await setSessionStatus(row.id, 'abandoned');
    return null;
  }

  return row;
}

/** One session by id, scoped to its trip. Null when it is not active any more. */
export async function activeSessionById(
  sessionId: string,
  tripId: string,
  trip: { endDate: string }
): Promise<PlanSessionRow | null> {
  const row = await db.query.planSessions.findFirst({
    where: and(eq(planSessions.id, sessionId), eq(planSessions.tripId, tripId)),
  });
  if (!row || row.status !== 'active') return null;

  if (isSessionExpired(row, trip)) {
    await setSessionStatus(row.id, 'abandoned');
    return null;
  }

  return row;
}

/**
 * Starts a session for a day, or returns the one that already existed.
 *
 * The insert can lose the partial unique index race, and losing it is not an
 * error: the other request created exactly the session this one wanted, and
 * two people planning the same day at once is one plan.
 */
export async function startSession(input: {
  userId: string;
  tripId: string;
  date: string;
  ask: string;
}): Promise<PlanSessionRow | null> {
  const now = new Date();
  const [row] = await db
    .insert(planSessions)
    .values({
      id: newId('ps'),
      userId: input.userId,
      tripId: input.tripId,
      date: input.date,
      status: 'active',
      ask: input.ask,
      picks: [],
      cards: [],
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning();

  if (row) return row;

  const existing = await db.query.planSessions.findFirst({
    where: and(
      eq(planSessions.tripId, input.tripId),
      eq(planSessions.date, input.date),
      eq(planSessions.status, 'active')
    ),
  });
  return existing ?? null;
}

/**
 * Stores the hand that was just dealt, and the ask it was dealt from.
 *
 * This is what makes a resume free. The feed redraws from these rows, so
 * reopening the planner is a database read and not a model call, which is the
 * cost promise the spec makes.
 */
export async function saveDealtHand(
  sessionId: string,
  ask: string,
  cards: PlanSessionCard[]
): Promise<void> {
  await db
    .update(planSessions)
    .set({ ask, cards, updatedAt: new Date() })
    .where(eq(planSessions.id, sessionId));
}

/** Stores what the traveller checked, so a resume comes back with their picks. */
export async function savePicks(sessionId: string, picks: PlanPick[]): Promise<void> {
  await db
    .update(planSessions)
    .set({ picks, updatedAt: new Date() })
    .where(eq(planSessions.id, sessionId));
}

export async function setSessionStatus(
  sessionId: string,
  status: 'active' | 'completed' | 'abandoned'
): Promise<void> {
  await db
    .update(planSessions)
    .set({ status, updatedAt: new Date() })
    .where(eq(planSessions.id, sessionId));
}

type TripRow = { id: string; endDate: string };

/**
 * Attaches each trip's active sessions to it, sweeping expired ones.
 *
 * It travels on the trip for the same reason `planSupported` does: the trip
 * page draws a resume card from it, and a card that appears a moment after the
 * empty state has already drawn is a flicker rather than a feature.
 *
 * Failure is an empty list, deliberately. A trip that loads without its resume
 * card is a trip page; a trip page that will not load is nothing.
 */
export async function withPlanSessions<T extends TripRow>(
  rows: T[]
): Promise<(T & { planSessions: PlanSessionSummary[] })[]> {
  if (rows.length === 0) return [];

  const byTrip = new Map<string, PlanSessionSummary[]>();

  try {
    const found = await db.query.planSessions.findMany({
      where: and(
        inArray(
          planSessions.tripId,
          rows.map((row) => row.id)
        ),
        eq(planSessions.status, 'active')
      ),
    });

    const ends = new Map(rows.map((row) => [row.id, row.endDate]));
    const expired: string[] = [];

    for (const session of found) {
      const endDate = ends.get(session.tripId);
      if (endDate && isSessionExpired(session, { endDate })) {
        expired.push(session.id);
        continue;
      }
      const list = byTrip.get(session.tripId) ?? [];
      list.push(toSummary(session));
      byTrip.set(session.tripId, list);
    }

    if (expired.length > 0) {
      await db
        .update(planSessions)
        .set({ status: 'abandoned', updatedAt: new Date() })
        .where(inArray(planSessions.id, expired));
    }
  } catch (error) {
    console.error('[drift-api] plan session read failed', error);
  }

  return rows.map((row) => ({ ...row, planSessions: byTrip.get(row.id) ?? [] }));
}
