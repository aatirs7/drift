import assert from 'node:assert/strict';
import test from 'node:test';

import { proposalBlockSchema } from '../src/lib/planBlocks';
import { createPlanSession, reviewProposal, runPlaceTool } from '../src/lib/planGate';
import { stubPlacesProvider } from '../src/lib/places';

/**
 * The gate is the feature, so it is the thing worth testing.
 *
 * These run against the stub provider rather than a mock, because the stub is
 * what the gate will be talking to until a provider is chosen, and a test
 * against a mock of a mock proves nothing.
 *
 * Run: npm test (in api/)
 */

const KYOTO = 'Kyoto, Japan';
/** A Wednesday. Kissa Master closes on Tuesdays, Nishiki Market on Wednesdays. */
const WEDNESDAY = '2026-09-16';
const THURSDAY = '2026-09-17';

function session() {
  return createPlanSession(stubPlacesProvider, KYOTO);
}

function proposal(fields: {
  date: string;
  itemType: 'flight' | 'train' | 'hotel' | 'food' | 'activity' | 'other';
  placeId: string | null;
  title?: string;
  alternatives?: Array<{ title: string; placeId: string }>;
}) {
  return proposalBlockSchema.parse({
    t: 'proposal',
    id: `p_${fields.placeId ?? 'none'}_${fields.date}`,
    date: fields.date,
    itemType: fields.itemType,
    meta: null,
    title: fields.title ?? 'Somewhere',
    subtitle: '',
    time: '12:30',
    placeId: fields.placeId,
    ...(fields.alternatives ? { alternatives: fields.alternatives } : {}),
  });
}

test('a placeId that never appeared in a tool result is dropped', async () => {
  const s = session();

  // The id is real, in the sense that the provider knows it. What it is not is
  // something this session searched for, which is the only thing that counts.
  const review = await reviewProposal(
    s,
    proposal({ date: THURSDAY, itemType: 'food', placeId: 'stub_kyoto_ippudo' })
  );

  assert.equal(review.ok, false);
  assert.match(review.ok === false ? review.reason : '', /did not come from a search_places result/);
});

test('a placeId from a search in this session passes', async () => {
  const s = session();
  await runPlaceTool(s, 'search_places', { query: 'ramen', category: 'food' });

  const review = await reviewProposal(
    s,
    proposal({ date: THURSDAY, itemType: 'food', placeId: 'stub_kyoto_ippudo' })
  );

  assert.equal(review.ok, true);
});

test('a searched but closed venue is dropped', async () => {
  const s = session();
  await runPlaceTool(s, 'search_places', { query: 'market', category: 'food' });
  assert.ok(s.verified.has('stub_kyoto_nishiki'));

  // Nishiki Market is shut on Wednesdays, and the model never checked.
  const closed = await reviewProposal(
    s,
    proposal({ date: WEDNESDAY, itemType: 'food', placeId: 'stub_kyoto_nishiki' })
  );
  assert.equal(closed.ok, false);
  assert.match(closed.ok === false ? closed.reason : '', /is not open on 2026-09-16/);

  // The same place the next day is fine, so the drop was about the date.
  const open = await reviewProposal(
    s,
    proposal({ date: THURSDAY, itemType: 'food', placeId: 'stub_kyoto_nishiki' })
  );
  assert.equal(open.ok, true);
});

test('the gate checks opening hours even when the model never called check_open', async () => {
  const s = session();
  await runPlaceTool(s, 'search_places', { query: 'market', category: 'food' });
  assert.equal(s.openChecks.size, 0);

  await reviewProposal(
    s,
    proposal({ date: WEDNESDAY, itemType: 'food', placeId: 'stub_kyoto_nishiki' })
  );

  assert.equal(s.openChecks.size, 1);
});

test('a null placeId is allowed once a day, and only on other', async () => {
  const s = session();

  const first = await reviewProposal(s, proposal({ date: THURSDAY, itemType: 'other', placeId: null }));
  assert.equal(first.ok, true);

  const second = await reviewProposal(s, proposal({ date: THURSDAY, itemType: 'other', placeId: null }));
  assert.equal(second.ok, false);
  assert.match(second.ok === false ? second.reason : '', /already has its one proposal/);

  // The cap is per day, so the next day starts fresh.
  const nextDay = await reviewProposal(s, proposal({ date: WEDNESDAY, itemType: 'other', placeId: null }));
  assert.equal(nextDay.ok, true);

  const wrongType = await reviewProposal(
    s,
    proposal({ date: '2026-09-18', itemType: 'food', placeId: null })
  );
  assert.equal(wrongType.ok, false);
});

test('a rejected proposal does not consume the daily allowance', async () => {
  const s = session();

  const wrongType = await reviewProposal(s, proposal({ date: THURSDAY, itemType: 'activity', placeId: null }));
  assert.equal(wrongType.ok, false);

  const allowed = await reviewProposal(s, proposal({ date: THURSDAY, itemType: 'other', placeId: null }));
  assert.equal(allowed.ok, true);
});

test('unverifiable alternatives are stripped, not fatal', async () => {
  const s = session();
  await runPlaceTool(s, 'search_places', { query: 'ramen', category: 'food' });

  const review = await reviewProposal(
    s,
    proposal({
      date: THURSDAY,
      itemType: 'food',
      placeId: 'stub_kyoto_ippudo',
      alternatives: [
        { title: 'Made up place', placeId: 'not_a_real_id' },
        { title: 'Kissa Master', placeId: 'stub_kyoto_kissa' },
      ],
    })
  );

  assert.equal(review.ok, true);
  if (review.ok) {
    assert.deepEqual(review.block.alternatives, [
      { title: 'Kissa Master', placeId: 'stub_kyoto_kissa' },
    ]);
  }
});

test('the verified address is filled in, so the Maps handoff has something to open', async () => {
  const s = session();
  await runPlaceTool(s, 'search_places', { query: 'ramen', category: 'food' });

  const review = await reviewProposal(
    s,
    proposal({ date: THURSDAY, itemType: 'food', placeId: 'stub_kyoto_ippudo' })
  );

  assert.equal(review.ok, true);
  if (review.ok) {
    assert.equal(review.block.meta?.address, '653-1 Bantoyacho, Nakagyo Ward, Kyoto');
  }
});

test('a search in a city the provider does not know verifies nothing', async () => {
  const s = createPlanSession(stubPlacesProvider, 'Ulaanbaatar, Mongolia');
  const outcome = await runPlaceTool(s, 'search_places', { query: 'dinner', category: 'food' });

  assert.equal(outcome.isError, false);
  assert.equal(s.verified.size, 0);

  const review = await reviewProposal(
    s,
    proposal({ date: THURSDAY, itemType: 'food', placeId: 'anything' })
  );
  assert.equal(review.ok, false);
});

test('a malformed tool argument comes back as a tool error, not a throw', async () => {
  const s = session();
  const outcome = await runPlaceTool(s, 'search_places', { query: '', category: 'spaceship' });
  assert.equal(outcome.isError, true);
});
