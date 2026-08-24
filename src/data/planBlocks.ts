import type { DateString, ItemMeta, ItemType, TimeString } from './types';

/**
 * The planner's wire format.
 *
 * The server streams NDJSON, one block per line, and the client renders each
 * block with a component that already exists. The model never emits markup,
 * styles or layout: it picks from this vocabulary and nothing else.
 *
 * This file is the contract between the API branch and the UI branch. It is
 * deliberately the only thing they share, and it lives in the app rather than
 * in api/ because the client is the side that must refuse to trust what it is
 * sent. The server imports the same shapes through its own zod copy.
 *
 * It conforms to the repo, not to the spec. The Phase 5 spec was written
 * expecting a `transit` item type carrying `meta.mode`, and expecting meta
 * fields named `carrier` and `number`. None of those exist. The real types are
 * the six in ItemType, transit is expressed as `flight` or `train`, and the
 * real meta is the seven fields in ItemMeta, of which `code` is the single
 * flight or service number. api/src/lib/validation.ts is strict, so a block
 * carrying an invented field would be rejected at the accept step, after the
 * user had already seen it and said yes. Conforming here is what keeps that
 * from happening.
 */

/** Bumped when a change would break an older client. Sent in the stream header. */
export const PLAN_SCHEMA_VERSION = 1;

export type PlanStreamHeader = {
  t: 'header';
  version: number;
};

/** One question, at most, and only when the answer genuinely changes the plan. */
export type QuestionBlock = {
  t: 'question';
  id: string;
  text: string;
  chips: string[];
  multi?: boolean;
};

/** A single dim line. Also how every failure is reported: never an alert. */
export type NoteBlock = {
  t: 'note';
  id: string;
  text: string;
};

export type DayHeaderBlock = {
  t: 'dayHeader';
  id: string;
  date: DateString;
  title: string;
};

/**
 * A proposed item, in the shape it will be written in if accepted.
 *
 * `placeId` is the verification receipt. The server only forwards a proposal
 * whose placeId came from a tool result in that session and passed an opening
 * hours check for that date, so a null placeId here means the block is one of
 * the few allowed unverifiable suggestions, capped at one per day and only on
 * type `other`.
 */
export type ProposalBlock = {
  t: 'proposal';
  id: string;
  date: DateString;
  itemType: ItemType;
  meta: ItemMeta | null;
  title: string;
  subtitle: string;
  /** Destination-local and naive, like every other time in the app. */
  time: TimeString | null;
  placeId: string | null;
  alternatives?: { title: string; placeId: string }[];
};

export type SummaryBlock = {
  t: 'summary';
  id: string;
  text: string;
  accepted: number;
  total: number;
};

export type PlanBlock =
  | QuestionBlock
  | NoteBlock
  | DayHeaderBlock
  | ProposalBlock
  | SummaryBlock;

export type PlanScope =
  | { kind: 'day'; date: DateString }
  | { kind: 'trip' };

/** What the client sends. Stateless: the whole conversation goes every time. */
export type PlanRequest = {
  tripId: string;
  scope: PlanScope;
  /** Blocks already streamed, so a resumed stream has context. */
  history?: PlanBlock[];
  /** Chip selections keyed by question id. */
  answers?: Record<string, string[]>;
};
