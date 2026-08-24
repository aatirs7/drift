import { z } from 'zod';

import {
  type OpenCheck,
  type PlaceCandidate,
  type PlacesProvider,
  placeCategories,
  travelModes,
} from './places';
import type { ProposalBlock } from './planBlocks';

/**
 * The verification gate.
 *
 * This is the point of the planner. A model that is merely asked to propose
 * real venues will still, eventually, propose a restaurant that closed in 2019
 * or a museum that shuts on the day it was booked for, and it will do so in
 * the same confident voice as everything else. So the rule is not a sentence
 * in the prompt: it is code, here, and the prompt is only a courtesy that
 * helps the model avoid tripping it.
 *
 * A proposal reaches the client only when both of these hold:
 *
 *   1. its placeId came back from a search in THIS session, and
 *   2. the provider says that place is open on that proposal's date.
 *
 * Nothing else counts. A placeId the model remembers from its training data,
 * from the conversation history the client replayed, or from a plausible
 * looking string it assembled itself, all fail the first test identically,
 * because the session's set of verified ids is built only from tool results
 * this server produced.
 *
 * The single exception is a proposal with no placeId at all, for the things
 * that are genuinely not venues ("walk the Philosopher's Path"). Those are
 * capped at one per day and only on itemType 'other', so the exception cannot
 * become the route around the rule.
 *
 * A dropped block is not silence. The caller injects the reason back as a tool
 * error, so the model learns what happened and can search properly instead of
 * repeating itself.
 */

/** Session state. Lives for one request and is never persisted. */
export type PlanSession = {
  provider: PlacesProvider;
  /** "Kyoto, Japan", passed to the provider as the `near` argument. */
  destination: string;
  /** Every place a search returned this session, by id. The trust set. */
  verified: Map<string, PlaceCandidate>;
  /** Opening checks already run, keyed `placeId|date`, so each runs once. */
  openChecks: Map<string, OpenCheck>;
  /** Forwarded proposals with no placeId, per date. Capped at one. */
  unverifiedPerDay: Map<string, number>;
  /** How many place tool calls ran. A plan is roughly 15 to 30 of them. */
  toolCalls: number;
};

export function createPlanSession(
  provider: PlacesProvider,
  destination: string
): PlanSession {
  return {
    provider,
    destination,
    verified: new Map(),
    openChecks: new Map(),
    unverifiedPerDay: new Map(),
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
 * Every search result is added to the session's verified set here, which is
 * the only way an id ever gets in. That is the whole mechanism: the gate later
 * asks a question this function is the sole answer to.
 */
export async function runPlaceTool(
  session: PlanSession,
  name: string,
  rawInput: unknown
): Promise<ToolOutcome> {
  session.toolCalls += 1;

  try {
    switch (name) {
      case 'search_places': {
        const input = searchPlacesInput.parse(rawInput);
        const candidates = await session.provider.searchPlaces(
          input.query,
          input.category,
          input.near ?? session.destination
        );
        for (const candidate of candidates) session.verified.set(candidate.placeId, candidate);
        if (candidates.length === 0) {
          return {
            result: {
              candidates: [],
              note: 'No candidates. Try a broader query or a different category.',
            },
            isError: false,
          };
        }
        return { result: { candidates }, isError: false };
      }

      case 'check_open': {
        const input = checkOpenInput.parse(rawInput);
        const check = await ensureOpenCheck(session, input.placeId, input.date);
        return { result: { placeId: input.placeId, date: input.date, ...check }, isError: false };
      }

      case 'travel_time': {
        const input = travelTimeInput.parse(rawInput);
        const minutes = await session.provider.travelTime(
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
    // error rather than ending the session.
    const message = error instanceof z.ZodError ? z.prettifyError(error) : 'tool failed';
    return { result: { error: message }, isError: true };
  }
}

/** The opening check for a place on a date, run at most once per session. */
async function ensureOpenCheck(
  session: PlanSession,
  placeId: string,
  date: string
): Promise<OpenCheck> {
  const key = `${placeId}|${date}`;
  const cached = session.openChecks.get(key);
  if (cached) return cached;

  const check = await session.provider.checkOpen(placeId, date);
  session.openChecks.set(key, check);
  return check;
}

export type Review =
  | { ok: true; block: ProposalBlock }
  | { ok: false; reason: string };

/**
 * The gate itself.
 *
 * Returns the block to forward, possibly with unverifiable alternatives
 * stripped, or the reason it was dropped. The reason is written for the model
 * to read, because that is where it goes.
 *
 * Note that this runs `check_open` itself when the model never did. The rule
 * is that a forwarded proposal has passed an opening check, not that the model
 * remembered to ask for one, and those are only the same thing if the gate
 * makes them the same thing.
 */
export async function reviewProposal(
  session: PlanSession,
  block: ProposalBlock
): Promise<Review> {
  if (block.placeId === null) {
    if (block.itemType !== 'other') {
      return {
        ok: false,
        reason: `A ${block.itemType} proposal needs a placeId from search_places. Only 'other' may have none.`,
      };
    }
    const used = session.unverifiedPerDay.get(block.date) ?? 0;
    if (used >= 1) {
      return {
        ok: false,
        reason: `${block.date} already has its one proposal without a placeId. Search for a real place instead.`,
      };
    }
    session.unverifiedPerDay.set(block.date, used + 1);
    return { ok: true, block };
  }

  const candidate = session.verified.get(block.placeId);
  if (!candidate) {
    return {
      ok: false,
      reason: `placeId "${block.placeId}" did not come from a search_places result in this session, so it cannot be proposed. Search first and use an id from the results.`,
    };
  }

  const check = await ensureOpenCheck(session, block.placeId, block.date);
  if (!check.open) {
    return {
      ok: false,
      reason: `${candidate.name} is not open on ${block.date}. Propose somewhere else, or move it to a day it is open.`,
    };
  }

  // Alternatives go through the same test. An unverifiable one is dropped
  // rather than failing the block, because the swap affordance is a nicety and
  // the main proposal has already earned its place.
  let alternatives = block.alternatives;
  if (alternatives && alternatives.length > 0) {
    const kept: NonNullable<ProposalBlock['alternatives']> = [];
    for (const alternative of alternatives) {
      if (!session.verified.has(alternative.placeId)) continue;
      const altCheck = await ensureOpenCheck(session, alternative.placeId, block.date);
      if (altCheck.open) kept.push(alternative);
    }
    alternatives = kept.length > 0 ? kept : undefined;
  }

  // The provider's address is better than anything the model would write, and
  // it is what the Maps handoff opens. Filled in only when the model left the
  // field empty, so it never overwrites something deliberate.
  const meta =
    candidate.address && !block.meta?.address
      ? { ...(block.meta ?? {}), address: candidate.address }
      : block.meta;

  return { ok: true, block: { ...block, meta: meta ?? null, alternatives } };
}
