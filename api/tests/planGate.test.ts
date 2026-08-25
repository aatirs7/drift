import assert from 'node:assert/strict';
import test from 'node:test';

import { suggestionCardBlockSchema } from '../src/lib/planBlocks';
import { admitPlace, createPlaceLedger, runPlaceTool, verifyPlace } from '../src/lib/planGate';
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

function ledger() {
  return createPlaceLedger(stubPlacesProvider, KYOTO);
}

test('a placeId that never appeared in a tool result is dropped', async () => {
  const l = ledger();

  // The id is real, in the sense that the provider knows it. What it is not is
  // something this request looked up, which is the only thing that counts.
  const verdict = await verifyPlace(l, 'stub_kyoto_ippudo', THURSDAY);

  assert.equal(verdict.ok, false);
  assert.match(verdict.ok === false ? verdict.reason : '', /did not come from a search_places result/);
});

test('a placeId from a search in this request passes', async () => {
  const l = ledger();
  await runPlaceTool(l, 'search_places', { query: 'ramen', category: 'food' });

  const verdict = await verifyPlace(l, 'stub_kyoto_ippudo', THURSDAY);

  assert.equal(verdict.ok, true);
});

test('a searched but closed venue is dropped', async () => {
  const l = ledger();
  await runPlaceTool(l, 'search_places', { query: 'market', category: 'food' });
  assert.ok(l.verified.has('stub_kyoto_nishiki'));

  // Nishiki Market is shut on Wednesdays, and the model never checked.
  const closed = await verifyPlace(l, 'stub_kyoto_nishiki', WEDNESDAY);
  assert.equal(closed.ok, false);
  assert.match(closed.ok === false ? closed.reason : '', /is not open on 2026-09-16/);

  // The same place the next day is fine, so the drop was about the date.
  const open = await verifyPlace(l, 'stub_kyoto_nishiki', THURSDAY);
  assert.equal(open.ok, true);
});

test('the gate checks opening hours even when the model never called check_open', async () => {
  const l = ledger();
  await runPlaceTool(l, 'search_places', { query: 'market', category: 'food' });
  assert.equal(l.openChecks.size, 0);

  await verifyPlace(l, 'stub_kyoto_nishiki', WEDNESDAY);

  assert.equal(l.openChecks.size, 1);
});

test('a verified place carries the provider address, so the Maps handoff has something to open', async () => {
  const l = ledger();
  await runPlaceTool(l, 'search_places', { query: 'ramen', category: 'food' });

  const verdict = await verifyPlace(l, 'stub_kyoto_ippudo', THURSDAY);

  assert.equal(verdict.ok, true);
  if (verdict.ok) {
    assert.equal(verdict.candidate.address, '653-1 Bantoyacho, Nakagyo Ward, Kyoto');
    // The card's meta line reads "{Area} . Opens {time}", so an empty area is
    // a visible gap rather than a missing nicety.
    assert.equal(verdict.candidate.area, 'Nakagyo');
  }
});

test('a search in a city the provider does not know verifies nothing', async () => {
  const l = createPlaceLedger(stubPlacesProvider, 'Ulaanbaatar, Mongolia');
  const outcome = await runPlaceTool(l, 'search_places', { query: 'dinner', category: 'food' });

  assert.equal(outcome.isError, false);
  assert.equal(l.verified.size, 0);

  const verdict = await verifyPlace(l, 'anything', THURSDAY);
  assert.equal(verdict.ok, false);
});

test('a malformed tool argument comes back as a tool error, not a throw', async () => {
  const l = ledger();
  const outcome = await runPlaceTool(l, 'search_places', { query: '', category: 'spaceship' });
  assert.equal(outcome.isError, true);
});

test('a detail lookup admits a place, which is how arrange trusts a pick', async () => {
  const l = ledger();

  // The arrange phase does no searching. It looks each pick up through the
  // provider and admits the answer, and that has to be enough provenance.
  const detail = await stubPlacesProvider.placeDetail('stub_kyoto_nijo');
  assert.ok(detail);
  admitPlace(l, {
    placeId: detail.placeId,
    name: detail.name,
    address: detail.address ?? '',
    // No day table: a pick arrives as a bare id from a stored session, so the
    // gate falls through to the provider and re-checks it properly.
    hoursByDay: [],
    latitude: null,
    longitude: null,
    category: 'activity',
    area: detail.area,
    rating: detail.rating,
    ratingCount: detail.ratingCount,
    priceLevel: detail.priceLevel,
    hours: detail.hours,
    photoRef: detail.photoRef,
  });

  // Still gated on the date: Nijo Castle is shut on Tuesdays, and admitting it
  // proves it is a place, not that it is open.
  const tuesday = await verifyPlace(l, 'stub_kyoto_nijo', '2026-09-15');
  assert.equal(tuesday.ok, false);

  const wednesday = await verifyPlace(l, 'stub_kyoto_nijo', WEDNESDAY);
  assert.equal(wednesday.ok, true);
});

test('the card schema refuses a card with no placeId, since v3 has no free text card', () => {
  const card = {
    t: 'suggestionCard',
    id: 'c1',
    placeId: 'stub_kyoto_kissa',
    name: 'Kissa Master',
    description: 'Six seat kissaten pouring siphon coffee since the seventies.',
    area: 'Kawaramachi',
    opensAt: '08:00',
    photoRef: null,
  };

  assert.equal(suggestionCardBlockSchema.safeParse(card).success, true);
  assert.equal(
    suggestionCardBlockSchema.safeParse({ ...card, placeId: null }).success,
    false
  );
  // A time is destination local and naive, and nothing else is a time.
  assert.equal(suggestionCardBlockSchema.safeParse({ ...card, opensAt: '8am' }).success, false);
});
