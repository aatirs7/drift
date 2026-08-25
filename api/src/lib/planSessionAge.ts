/**
 * When a planning session stops being worth resuming.
 *
 * Kept free of the database on purpose, for the same reason src/lib/schedule.ts
 * on the mobile side is kept free of expo-notifications: the rule is the part
 * worth reading and worth testing, and a rule that can only be exercised by
 * standing up a database does not get exercised.
 *
 * Expiry runs on read. There is no cron in this project, in any phase (see
 * AGENTS.md), and a cron would be the wrong shape anyway: nobody is harmed by
 * a stale session sitting in a table, only by one being offered as a resume,
 * and the moment it would be offered is the moment something reads it.
 */

/** How long an untouched session stays resumable. */
export const SESSION_MAX_AGE_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether an active session should be abandoned instead of offered.
 *
 * Two ways to go stale, and they catch different things. Fourteen days is
 * about a person who started planning and moved on. Past the trip's end date
 * is about a plan that can no longer be added to anything, however recently it
 * was touched.
 *
 * The date comparison is a plain string compare of naive dates against a UTC
 * today, which is the one place in this feature where that is honest: a trip
 * that ended yesterday somewhere else may keep its card for a few more hours,
 * and the cost of that is a card, not a wrong itinerary. Nothing here is ever
 * converted for display, per THE TIMEZONE RULE.
 */
export function isSessionExpired(
  session: { createdAt: Date },
  trip: { endDate: string },
  now: Date = new Date()
): boolean {
  if (now.getTime() - session.createdAt.getTime() > SESSION_MAX_AGE_DAYS * DAY_MS) return true;
  return now.toISOString().slice(0, 10) > trip.endDate;
}
