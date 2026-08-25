import { z } from 'zod';

import {
  type OpenCheck,
  type PlaceCandidate,
  type PlacesProvider,
  placeCategories,
  travelModes,
} from './places';

/**
 * The verification gate.
 *
 * This is the point of the planner. A model that is merely asked to suggest
 * real venues will still, eventually, suggest a restaurant that closed in 2019
 * or a museum that shuts on the day it was picked for, and it will do so in
 * the same confident voice as everything else. So the rule is not a sentence
 * in the prompt: it is code, here, and the prompt is only a courtesy that
 * helps the model avoid tripping it.
 *
 * A card reaches the client only when both of these hold:
 *
 *   1. its placeId came back from a provider call THIS SERVER made, and
 *   2. the provider says that place is open on the day being planned.
 *
 * Nothing else counts. A placeId the model remembers from its training data,
 * from a hand it was shown earlier, or from a plausible looking string it
 * assembled itself, all fail the first test identically, because the ledger's
 * set of verified ids is built only from tool results this server produced.
 *
 * v3 removed the one exception v2 carried, a proposal with no placeId at all
 * for things that are not venues. The results feed has no free text card:
 * something nobody can vouch for is a manual add, not a suggestion, and an
 * exception that exists is an exception the model will find.
 *
 * A dropped block is not silence. The caller injects the reason back as a tool
 * error, so the model learns what happened and can search properly instead of
 * repeating itself.
 */

/**
 * What this request has proved about places, and nothing else.
 *
 * It is called a ledger rather than a session because "session" already means
 * a resumable plan_sessions row and a model conversation, and three meanings
 * for one word in one feature is two too many. This one lives for a single
 * request and is never persisted.
 */
export type PlaceLedger = {
  provider: PlacesProvider;
  /** "Kyoto, Japan", passed to the provider as the `near` argument. */
  destination: string;
  /** Every place a provider call returned this request, by id. The trust set. */
  verified: Map<string, PlaceCandidate>;
  /** Opening checks already run, keyed `placeId|date`, so each runs once. */
  openChecks: Map<string, OpenCheck>;
  /** How many place tool calls ran. A hand is roughly 5 to 15 of them. */
  toolCalls: number;
};

export function createPlaceLedger(
  provider: PlacesProvider,
  destination: string
): PlaceLedger {
  return {
    provider,
    destination,
    verified: new Map(),
    openChecks: new Map(),
    toolCalls: 0,
  };
}

export const searchPlacesInput = z.object({
  query: z.string().min(1).max(120),
  category: z.enum(placeCategories),
  /** Optional: defaults to the trip's own destination, which is the usual case. */
  near: z.string().min(1).max(160).optional(),
});

export const checkOpenInput = z.object({
  placeId: z.string().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD'),
});

export const travelTimeInput = z.object({
  fromPlaceId: z.string().min(1).max(200),
  toPlaceId: z.string().min(1).max(200),
  mode: z.enum(travelModes),
});

export type PlaceToolName = 'search_places' | 'check_open' | 'travel_time';

export type ToolOutcome = {
  /** JSON-serialisable, handed straight back to the model. */
  result: unknown;
  isError: boolean;
};

/**
 * Runs one place tool and records what it proved.
 *
 * Every search result is added to the ledger's verified set here, which is one
 * of only two ways an id ever gets in. That is the whole mechanism: the gate
 * later asks a question this function is almost the sole answer to.
 */
/**
 * A candidate as the model needs to see it, which is less than we hold.
 *
 * The ledger keeps the whole candidate, because the gate and the card need it.
 * The model gets a projection, and the difference is not cosmetic: photoRef is
 * a signed URL a few hundred characters long, and a search returns a dozen
 * candidates whose tool result is replayed into the context on every
 * subsequent turn. Sending it multiplied the input of a single planning
 * session roughly tenfold the day a real provider was wired, from about
 * twenty thousand tokens to two hundred and thirty thousand.
 *
 * The model cannot use a photo, a rating count or a postcode. It picks places
 * and paces a day, so it gets what that needs and nothing else.
 */
function forModel(candidate: PlaceCandidate) {
  return {
    placeId: candidate.placeId,
    name: candidate.name,
    area: candidate.area,
    category: candidate.category,
    rating: candidate.rating,
    priceLevel: candidate.priceLevel,
    hours: candidate.hours,
  };
}

export async function runPlaceTool(
  ledger: PlaceLedger,
  name: string,
  rawInput: unknown
): Promise<ToolOutcome> {
  ledger.toolCalls += 1;

  try {
    switch (name) {
      case 'search_places': {
        const input = searchPlacesInput.parse(rawInput);
        const candidates = await ledger.provider.searchPlaces(
          input.query,
          input.category,
          input.near ?? ledger.destination
        );
        for (const candidate of candidates) admitPlace(ledger, candidate);
        if (candidates.length === 0) {
          return {
            result: {
              candidates: [],
              note: 'No candidates. Try a broader query or a different category.',
            },
            isError: false,
          };
        }
        return { result: { candidates: candidates.map(forModel) }, isError: false };
      }

      case 'check_open': {
        const input = checkOpenInput.parse(rawInput);
        const check = await ensureOpenCheck(ledger, input.placeId, input.date);
        return { result: { placeId: input.placeId, date: input.date, ...check }, isError: false };
      }

      case 'travel_time': {
        const input = travelTimeInput.parse(rawInput);
        const minutes = await ledger.provider.travelTime(
          input.fromPlaceId,
          input.toPlaceId,
          input.mode
        );
        return {
          result:
            minutes === null
              ? { minutes: null, note: 'Unknown. Pace the day conservatively.' }
              : { minutes, mode: input.mode },
          isError: false,
        };
      }

      default:
        return { result: { error: `Unknown tool "${name}".` }, isError: true };
    }
  } catch (error) {
    // A bad argument is the model's mistake to fix, so it goes back as a tool
    // error rather than ending the run.
    const message = error instanceof z.ZodError ? z.prettifyError(error) : 'tool failed';
    return { result: { error: message }, isError: true };
  }
}

/**
 * Puts a candidate in the trust set. The other way in, besides a search.
 *
 * The arrange phase needs this. Its picks are ids the suggest phase verified
 * and the server itself wrote to the session row, arriving hours later in a
 * request with no searches in it. Looking each one up through the provider and
 * admitting the answer is the same provenance a search gives (this server
 * asked, the provider answered), and it is why the caller must only ever pass
 * this a candidate a provider just returned, never one assembled from a
 * request body.
 */
export function admitPlace(ledger: PlaceLedger, candidate: PlaceCandidate): void {
  ledger.verified.set(candidate.placeId, candidate);
}

/** The opening check for a place on a date, run at most once per request. */
async function ensureOpenCheck(
  ledger: PlaceLedger,
  placeId: string,
  date: string
): Promise<OpenCheck> {
  const key = `${placeId}|${date}`;
  const cached = ledger.openChecks.get(key);
  if (cached) return cached;

  // Answer from the search result when we have one.
  //
  // A text search already returns opening hours, and a candidate keeps them,
  // so verifying a place we just found is free. Asking the provider again is a
  // separately billed Place Details lookup per candidate, which was quietly
  // the single largest line in a planning session: twelve of them to re-learn
  // what twelve candidates already told us.
  //
  // The provider is still asked for an id that never came from a search in
  // this run, which is exactly the case the gate exists to catch, and it will
  // be dropped for want of provenance anyway.
  const known = ledger.verified.get(placeId);
  if (known && known.hoursByDay.length === 7) {
    const hours = known.hoursByDay[googleDayOf(date)] ?? null;
    const check: OpenCheck = hours === null ? { open: false, hours: null } : { open: true, hours };
    ledger.openChecks.set(key, check);
    return check;
  }

  const check = await ledger.provider.checkOpen(placeId, date);
  ledger.openChecks.set(key, check);
  return check;
}

/** Sunday is 0, matching the seven day table a candidate carries. */
function googleDayOf(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

export type Verdict =
  | { ok: true; candidate: PlaceCandidate }
  | { ok: false; reason: string };

/**
 * The gate itself: is this place real, and is it open that day.
 *
 * Both phases need exactly this and nothing else, which is why it is a
 * primitive rather than something buried inside whichever block review needed
 * it first. A card and an arranged row are different shapes with the same
 * question underneath.
 *
 * Note that it runs the opening check itself when the model never did. The
 * rule is that a forwarded place has passed an opening check, not that the
 * model remembered to ask for one, and those are only the same thing if the
 * gate makes them the same thing.
 *
 * The reason is written for the model to read, because that is where it goes.
 */
export async function verifyPlace(
  ledger: PlaceLedger,
  placeId: string,
  isoDate: string
): Promise<Verdict> {
  const candidate = ledger.verified.get(placeId);
  if (!candidate) {
    return {
      ok: false,
      reason: `placeId "${placeId}" did not come from a search_places result in this session, so it cannot be used. Search first and use an id from the results.`,
    };
  }

  const check = await ensureOpenCheck(ledger, placeId, isoDate);
  if (!check.open) {
    return {
      ok: false,
      reason: `${candidate.name} is not open on ${isoDate}. Use somewhere else.`,
    };
  }

  return { ok: true, candidate };
}
