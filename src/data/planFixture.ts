/**
 * Recorded planner streams, replayed through planStream to drive the UI.
 *
 * /api/plan is being built on another branch, so this is what the sheet reads
 * from until it exists. It is not only a stand in: a live model cannot be
 * asked to fail its provider on cue, so the failure fixtures below are the
 * only way the note block paths get exercised at all, and they stay useful
 * after the endpoint lands.
 *
 * NDJSON, one block per line, exactly as the server will send it. The happy
 * path deliberately contains two lines the client must throw away: a block
 * type this build does not know, and a proposal carrying `mode`, the field the
 * Phase 5 spec invented and the shipped schema does not have. Neither may
 * reach the screen and neither may stop the stream.
 */

const HEADER = '{"t":"header","version":1}';

/**
 * A day plan, in two halves.
 *
 * The split is not a fixture convenience: a question ends the response. The
 * endpoint is stateless, so the server has nothing to say until the chips come
 * back, and the client reopens the stream with the answer and the history it
 * already has. Replaying these two in order is exactly that round trip.
 */
export const PLAN_DAY = [
  HEADER,
  '{"t":"note","id":"n1","text":"Kyoto, Thursday the 17th. Nothing booked yet."}',
  '{"t":"question","id":"q1","text":"How far do you want to go today?","chips":["Stay central","Half day out","Full day out"]}',
].join('\n');

export const PLAN_DAY_RESUMED = [
  HEADER,
  '{"t":"dayHeader","id":"d1","date":"2026-09-17","title":"Central Kyoto"}',
  '{"t":"proposal","id":"p1","date":"2026-09-17","itemType":"food","meta":{"address":"558 Matsubaracho, Higashiyama Ward"},"title":"Breakfast at Kissa Master","subtitle":"Kissaten, opens 07:00","time":"08:15","placeId":"pl_kissa_master"}',
  '{"t":"soundtrack","id":"x1","tracks":["nope"]}',
  '{"t":"proposal","id":"p2","date":"2026-09-17","itemType":"activity","meta":{"address":"Nijojocho 541, Nakagyo Ward"},"title":"Nijo Castle","subtitle":"Ninomaru Palace, allow 90 minutes","time":"09:45","placeId":"pl_nijo","alternatives":[{"title":"Kyoto Imperial Palace","placeId":"pl_gosho"},{"title":"Toji Temple","placeId":"pl_toji"}]}',
  '{"t":"proposal","id":"p3","date":"2026-09-17","itemType":"train","meta":{"from":"Nijo","to":"Demachiyanagi","code":"Karasuma Line","mode":"train"},"title":"Subway to Demachiyanagi","subtitle":"Suggestion, not booked","time":"12:10","placeId":null}',
  '{"t":"proposal","id":"p4","date":"2026-09-17","itemType":"food","meta":{"address":"Kawaramachi Dori, Nakagyo Ward"},"title":"Lunch at Sarasa Nishijin","subtitle":"Bathhouse cafe, no reservations","time":"12:45","placeId":"pl_sarasa"}',
  '{"t":"proposal","id":"p5","date":"2026-09-17","itemType":"other","meta":null,"title":"Walk the Kamo riverbank","subtitle":"Demachiyanagi south, about an hour","time":null,"placeId":null}',
  '{"t":"proposal","id":"p6","date":"2026-09-17","itemType":"food","meta":{"address":"Pontocho Dori, Nakagyo Ward","confirmation":""},"title":"Dinner at Pontocho Robin","subtitle":"Counter seating, book ahead","time":"19:00","placeId":"pl_robin"}',
  '{"t":"summary","id":"s1","text":"Six suggestions, all verified open that day.","accepted":0,"total":6}',
].join('\n');

/** The whole trip: two empty days, no question, so the pill arrives sooner. */
export const PLAN_TRIP = [
  HEADER,
  '{"t":"note","id":"n1","text":"Filling the Kyoto days with nothing booked."}',
  '{"t":"dayHeader","id":"d1","date":"2026-09-17","title":"Central Kyoto"}',
  '{"t":"proposal","id":"p1","date":"2026-09-17","itemType":"activity","meta":{"address":"Nijojocho 541, Nakagyo Ward"},"title":"Nijo Castle","subtitle":"Ninomaru Palace, allow 90 minutes","time":"09:45","placeId":"pl_nijo"}',
  '{"t":"proposal","id":"p2","date":"2026-09-17","itemType":"food","meta":{"address":"Kawaramachi Dori, Nakagyo Ward"},"title":"Lunch at Sarasa Nishijin","subtitle":"Bathhouse cafe, no reservations","time":"12:45","placeId":"pl_sarasa"}',
  '{"t":"dayHeader","id":"d2","date":"2026-09-18","title":"Northern hills"}',
  '{"t":"proposal","id":"p3","date":"2026-09-18","itemType":"train","meta":{"from":"Demachiyanagi","to":"Kurama","code":"Eizan Line"},"title":"Eizan train to Kurama","subtitle":"Suggestion, not booked","time":"09:20","placeId":null}',
  '{"t":"proposal","id":"p4","date":"2026-09-18","itemType":"activity","meta":{"address":"1074 Kuramahonmachi, Sakyo Ward"},"title":"Kurama to Kibune hike","subtitle":"Two hours, temple at the top","time":"10:30","placeId":"pl_kurama"}',
  '{"t":"summary","id":"s1","text":"Four suggestions across two days.","accepted":0,"total":4}',
].join('\n');

/** The places provider is down. Partial stream, then a note, and no summary. */
export const PLAN_PROVIDER_DOWN = [
  HEADER,
  '{"t":"dayHeader","id":"d1","date":"2026-09-17","title":"Central Kyoto"}',
  '{"t":"note","id":"n1","text":"Can\'t verify places right now. Try again later."}',
].join('\n');

/** The model wrote, but nothing survived validation. */
export const PLAN_NOTHING_USABLE = [
  HEADER,
  '{"t":"proposal","id":"p1","date":"tomorrow","itemType":"brunch","title":"","time":"soon"}',
  '{"t":"note","id":"n1","text":"Couldn\'t put a plan together. Try again later."}',
].join('\n');

/** A server talking a schema this build cannot read. */
export const PLAN_FUTURE_SCHEMA = [
  '{"t":"header","version":2}',
  '{"t":"canvas","id":"c1","widgets":[]}',
].join('\n');

/**
 * The named runs, and what a resumed stream sends after each.
 *
 * `EXPO_PUBLIC_PLAN_FIXTURE` picks one, which is how the failure states get
 * looked at rather than reasoned about. Unset means the scope decides.
 */
export const PLAN_FIXTURES = {
  day: { first: PLAN_DAY, resumed: PLAN_DAY_RESUMED },
  trip: { first: PLAN_TRIP, resumed: PLAN_TRIP },
  providerDown: { first: PLAN_PROVIDER_DOWN, resumed: PLAN_PROVIDER_DOWN },
  nothingUsable: { first: PLAN_NOTHING_USABLE, resumed: PLAN_NOTHING_USABLE },
  futureSchema: { first: PLAN_FUTURE_SCHEMA, resumed: PLAN_FUTURE_SCHEMA },
} as const;

export type PlanFixture = keyof typeof PLAN_FIXTURES;

export function isPlanFixture(name: string): name is PlanFixture {
  return name in PLAN_FIXTURES;
}
