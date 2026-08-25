import type { PlaceDetail } from './planBlocks';

/**
 * Recorded planner streams, replayed through planStream to drive the flow.
 *
 * /api/plan/suggest and /api/plan/arrange are being built on another branch,
 * so this is what the flow reads from until they exist. It is not only a
 * stand in: a live model cannot be asked to fail its provider on cue, so the
 * failure fixtures below are the only way the note block paths get exercised
 * at all, and they stay useful after the endpoints land.
 *
 * NDJSON, one block per line, exactly as the server will send it. Each happy
 * path deliberately contains lines the client must throw away: a block type
 * this build does not know, a card missing a field it will be read through,
 * and a card from the wrong phase. None may reach the screen and none may
 * stop the stream.
 *
 * `photoRef` is null on every card here, which is not laziness. Google Places
 * is not wired, so it is null in production too, and a fixture that invented
 * one would be testing a surface the app cannot currently reach.
 */

const HEADER = '{"t":"header","version":3}';

/** One deck of cards for a Kyoto day, from a food and temples ask. */
export const SUGGEST = [
  HEADER,
  '{"t":"session","id":"s1","sessionId":"ses_fixture_1","ask":"Slow morning, great coffee, one big temple"}',
  '{"t":"suggestionCard","id":"c1","placeId":"pl_kissa_master","name":"Kissa Master","description":"Tiny standing room espresso bar wedged into a parking lot, three stools and a queue.","area":"Higashiyama","opensAt":"07:00","photoRef":null}',
  '{"t":"suggestionCard","id":"c2","placeId":"pl_weekenders","name":"Weekenders Coffee Tominokoji","description":"A wooden hut at the back of a car park, roasting its own beans since long before it was fashionable.","area":"Nakagyo","opensAt":"07:30","photoRef":null}',
  '{"t":"soundtrack","id":"x1","tracks":["nope"]}',
  '{"t":"suggestionCard","id":"c3","placeId":"pl_nanzenji","name":"Nanzen-ji","description":"Zen complex with a brick aqueduct running straight through it, and almost nobody on the upper path.","area":"Sakyo","opensAt":"08:40","photoRef":null}',
  '{"t":"suggestionCard","id":"c4","placeId":"pl_missing_name","area":"Nowhere","description":"A card with no name, which must never render.","opensAt":null,"photoRef":null}',
  '{"t":"suggestionCard","id":"c5","placeId":"pl_sarasa","name":"Sarasa Nishijin","description":"Cafe inside a 1930s bathhouse, tiled walls to the ceiling, curry rice at the counter.","area":"Kita","opensAt":"11:30","photoRef":null}',
  '{"t":"arrangedItem","id":"wrong","placeId":"pl_x","name":"An arrange block in the suggest phase","time":"10:00","itemType":"food","subtitle":""}',
  '{"t":"suggestionCard","id":"c6","placeId":"pl_toji","name":"Toji Temple","description":"The tallest wooden pagoda in Japan, best on the 21st when the flea market swallows the grounds.","area":"Minami","opensAt":"08:00","photoRef":null}',
  '{"t":"suggestionCard","id":"c7","placeId":"pl_kamo","name":"Kamo River Delta","description":"Where two rivers meet and the city sits on the bank all afternoon. Stepping stones, no ticket.","area":"Sakyo","opensAt":null,"photoRef":null}',
  '{"t":"suggestionCard","id":"c8","placeId":"pl_ippodo","name":"Ippodo Tea Kaboku","description":"Two hundred year old tea house with a tasting room out the back and a timer for the steep.","area":"Nakagyo","opensAt":"10:00","photoRef":null}',
  '{"t":"summary","id":"sum1","text":"Seven places, all open Thursday.","total":7}',
].join('\n');

/** The provider is down. Everything the user sees of it is one dim line. */
export const SUGGEST_FAILED = [
  HEADER,
  '{"t":"session","id":"s1","sessionId":"ses_fixture_1","ask":"Slow morning, great coffee, one big temple"}',
  '{"t":"note","id":"n1","text":"Could not check whether anywhere is open today. Try again later."}',
].join('\n');

/**
 * Three picks sequenced around a train the day already had.
 *
 * The train arrives with `placeId` null and `existingItemId` set, which is
 * what makes it render as a fixed anchor at full opacity rather than as
 * something the planner chose.
 */
export const ARRANGE = [
  HEADER,
  '{"t":"session","id":"s1","sessionId":"ses_fixture_1","ask":"Slow morning, great coffee, one big temple"}',
  '{"t":"arrangedItem","id":"a1","placeId":"pl_kissa_master","name":"Kissa Master","time":"08:15","itemType":"food","subtitle":"Kissaten, opens 07:00","note":"Three stools, so go before the queue forms at nine.","photoRef":null,"address":"558 Matsubaracho, Higashiyama Ward","travelToNext":{"minutes":18,"mode":"walk"}}',
  '{"t":"arrangedItem","id":"a2","placeId":"pl_nanzenji","name":"Nanzen-ji","time":"09:20","itemType":"activity","subtitle":"Zen complex, allow 90 minutes","note":"Walk up past the aqueduct, the crowds stop at the gate.","photoRef":null,"address":"Nanzenji Fukuchicho, Sakyo Ward","travelToNext":{"minutes":26,"mode":"transit"}}',
  '{"t":"arrangedItem","id":"a3","placeId":null,"existingItemId":"__anchor__","name":"Train to Arashiyama","time":"14:00","itemType":"train","subtitle":"Suggestion, not booked","travelToNext":{"minutes":9,"mode":"walk"}}',
  '{"t":"arrangedItem","id":"a4","placeId":"pl_sarasa","name":"Sarasa Nishijin","time":"16:30","itemType":"food","subtitle":"Bathhouse cafe, no reservations","note":"Last orders are early, and it fills up the moment school ends.","photoRef":null,"address":"Kurumazakicho, Kita Ward"}',
  '{"t":"summary","id":"sum2","text":"Three picks around one fixed train.","total":4}',
].join('\n');

export const PLAN_FIXTURES = {
  suggest: SUGGEST,
  suggestFailed: SUGGEST_FAILED,
  arrange: ARRANGE,
} as const;

export type PlanFixtureName = keyof typeof PLAN_FIXTURES;

export function isPlanFixture(name: string): name is PlanFixtureName {
  return name in PLAN_FIXTURES;
}

/**
 * A place detail, for exercising the sheet with no endpoint behind it.
 *
 * Derived from the id rather than looked up, so any card opens something. The
 * point of the fixture is the shape and the arrival order, not the facts.
 */
export function fixtureDetail(placeId: string, name: string): PlaceDetail {
  const hash = [...placeId].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return {
    placeId,
    name,
    category: ['Cafe', 'Temple', 'Tea house', 'Bar'][hash % 4] ?? 'Cafe',
    area: ['Higashiyama', 'Nakagyo', 'Sakyo', 'Kita'][hash % 4] ?? 'Higashiyama',
    address: '558 Matsubaracho, Higashiyama Ward, Kyoto',
    hours: hash % 3 === 0 ? 'Closed Tuesdays' : `Open, until ${18 + (hash % 5)}:00`,
    priceLevel: hash % 5,
    rating: Math.round((3.6 + (hash % 14) / 10) * 10) / 10,
    ratingCount: 120 + (hash % 900),
    photoRef: null,
    photoRefs: [],
    photoAttribution: null,
  };
}
