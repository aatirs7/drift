import assert from 'node:assert/strict';
import test from 'node:test';

import { SESSION_MAX_AGE_DAYS, isSessionExpired } from '../src/lib/planSessionAge';

/**
 * When a resume card stops being offered.
 *
 * The rule is deliberately free of the database so it can be read and tested
 * on its own, and this is that test. Every case pins `now`, because a rule
 * about time that is tested against the real clock is a rule that passes until
 * the day it does not.
 *
 * Run: npm test (in api/)
 */

const NOW = new Date('2026-09-16T12:00:00Z');

function daysBefore(days: number): Date {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
}

/** A trip still running: it ends a week after the clock in these tests. */
const RUNNING = { endDate: '2026-09-23' };

test('a session started today survives', () => {
  assert.equal(isSessionExpired({ createdAt: daysBefore(0) }, RUNNING, NOW), false);
});

test('a session survives right up to the age limit and not past it', () => {
  assert.equal(
    isSessionExpired({ createdAt: daysBefore(SESSION_MAX_AGE_DAYS - 1) }, RUNNING, NOW),
    false
  );
  assert.equal(
    isSessionExpired({ createdAt: daysBefore(SESSION_MAX_AGE_DAYS + 1) }, RUNNING, NOW),
    true
  );
});

test('a session on a trip that has ended expires however new it is', () => {
  // Started an hour ago, on a trip that finished yesterday. Nothing can be
  // added to that day any more, so the card is offering something impossible.
  assert.equal(
    isSessionExpired({ createdAt: daysBefore(0) }, { endDate: '2026-09-15' }, NOW),
    true
  );
});

test('the last day of a trip is not past it', () => {
  // The boundary is the one worth pinning: a traveller planning the evening of
  // their final day is the exact case an off by one would break.
  assert.equal(
    isSessionExpired({ createdAt: daysBefore(1) }, { endDate: '2026-09-16' }, NOW),
    false
  );
});
