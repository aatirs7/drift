import type { DateString, ItemType, TimeString } from './types';

/**
 * The planner's wire format, v3.
 *
 * v3 changed what the model is for. In v2 it authored a day and the user
 * approved it, so the vocabulary described finished itinerary rows. In v3 it
 * scouts and it schedules: it returns places to browse, and later it sequences
 * the ones the user picked. Those are two different streams, from two
 * endpoints, sharing one session.
 *
 * The server streams NDJSON, one block per line, and the client renders each
 * block with a component that already exists. The model never emits markup,
 * styles or layout: it picks from this vocabulary and nothing else.
 *
 * This file is the contract between the API and the UI. It lives in the app
 * rather than in api/ because the client is the side that must refuse to trust
 * what it is sent. The server mirrors it in zod, built on the same item
 * validator the accept step runs, so a block that would be rejected on accept
 * can never be rendered in the first place.
 *
 * It conforms to the repo, not to the spec. There is no `transit` item type
 * and no `meta.mode`: transit is `flight` or `train`, and a flight or service
 * number is `code`. api/src/lib/validation.ts is strict and it wins.
 */

/**
 * Bumped when a change would break an older client. Sent in the stream header.
 *
 * 3 rather than 2 because v2.x never shipped a version of its own, and
 * matching the spec number is worth more than a tidy sequence.
 */
export const PLAN_SCHEMA_VERSION = 3;

export type PlanStreamHeader = {
  t: 'header';
  version: number;
};

/**
 * The session this stream belongs to.
 *
 * Sent once, first, after the header. A session outlives the stream that
 * created it: the user can close the app between picking and arranging, so the
 * client needs the id in order to resume, and the server needs somewhere to
 * have put the picks. See PlanSessionSummary.
 */
export type SessionBlock = {
  t: 'session';
  id: string;
  sessionId: string;
  /** The ask this hand was dealt from, trip taste or a day override. */
  ask: string;
};

/** A single dim line. Also how every failure is reported: never an alert. */
export type NoteBlock = {
  t: 'note';
  id: string;
  text: string;
};

/**
 * One place to browse, in the results feed.
 *
 * Everything here has been verified: the server only forwards a card whose
 * placeId came from a tool result in this session and passed an opening hours
 * check for the day being planned. There is no free text card, because a place
 * nobody can vouch for is a manual add, not a suggestion.
 *
 * `photoRef` is a provider reference rather than a URL, and the client
 * resolves it through the API. Photos are fetched and never persisted. It is
 * null while the stub provider is in place, because a stock photo matched on a
 * venue's name is not a photo of that venue, and a card that quietly implies
 * otherwise is worse than a card with no photo. The card renders a monochrome
 * field until a real provider supplies the reference.
 */
export type SuggestionCardBlock = {
  t: 'suggestionCard';
  id: string;
  placeId: string;
  name: string;
  /** One line the model wrote about this place, specific and not a category. */
  description: string;
  /** Neighbourhood or district, for the dim meta line. */
  area: string;
  /** Destination-local and naive, or null when the place has no set hours. */
  opensAt: TimeString | null;
  photoRef: string | null;
};

/** How someone gets between two rows. Rendered as dim connector text. */
export type TravelMode = 'walk' | 'transit' | 'drive';

/**
 * One row of the arranged day.
 *
 * Two kinds share the shape. A suggested pick carries a placeId, a photo and a
 * note. An item the day already held is echoed back with `existingItemId` set
 * and `placeId` null, so the client renders it as the fixed anchor it is
 * rather than as something the planner chose.
 *
 * `itemType` and `subtitle` are not in the v3 spec's sketch of this block.
 * They are here because confirming writes a trip_items row, which needs a type
 * to store and an icon to draw. Deriving them on the client from the place
 * category would put that guess on the wrong side of the trust boundary.
 */
export type ArrangedItemBlock = {
  t: 'arrangedItem';
  id: string;
  /** Null exactly when this is an echo of an item the day already had. */
  placeId: string | null;
  existingItemId?: string;
  name: string;
  /** Destination-local and naive, like every other time in the app. */
  time: TimeString;
  itemType: ItemType;
  subtitle: string;
  /** One practical line, on suggested rows only. */
  note?: string;
  photoRef?: string;
  /** What Maps would open, and what lands in meta.address. */
  address?: string;
  /** To the row below. Absent on the last row and when unknown. */
  travelToNext?: {
    minutes: number;
    mode: TravelMode;
  };
};

export type SummaryBlock = {
  t: 'summary';
  id: string;
  text: string;
  total: number;
};

/** Everything the model may emit. The header and session are the server's. */
export type PlanBlock =
  | SessionBlock
  | NoteBlock
  | SuggestionCardBlock
  | ArrangedItemBlock
  | SummaryBlock;

/**
 * A place, in full, for the detail sheet.
 *
 * Fetched live every time the sheet opens and never stored, because a
 * provider's terms generally permit keeping the id and little else. `placeId`
 * is the only field here allowed to reach the database, and it reaches it on
 * an accepted item and nowhere else.
 *
 * Every field but the id and the name is nullable. Rows appear as they arrive
 * and a row with nothing in it is not drawn, so a thin provider answer gives a
 * shorter sheet rather than a sheet full of dashes.
 */
export type PlaceDetail = {
  placeId: string;
  name: string;
  category: string;
  area: string;
  address: string | null;
  /** "Open, until 22:00" or "Closed Tuesdays", already phrased by the server. */
  hours: string | null;
  /** 0 to 4, rendered as a lit count of four currency marks. */
  priceLevel: number | null;
  rating: number | null;
  ratingCount: number | null;
  photoRef: string | null;
  /**
   * Up to three photographs of this place, the first being photoRef.
   *
   * A card shows one because a card is a glance. A detail sheet is where
   * someone decides whether to go, and one photograph of a room tells you
   * much less than three do. Empty when the provider has none.
   */
  photoRefs: string[];
  /**
   * The provider's required photo credit, verbatim.
   *
   * Rendered in tiny dim text on the sheet. This is a licence term rather than
   * a nicety, exactly like the Unsplash credit line under a hero photo.
   */
  photoAttribution: string | null;
};

/**
 * One pick, as the session remembers it.
 *
 * Enough to redraw the resume card and to restore the checked state of the
 * feed without a model call. The name and photoRef are carried rather than
 * refetched because a resume that had to call the provider would not be free,
 * and the card has to draw at first paint.
 */
export type PlanPick = {
  placeId: string;
  name: string;
  photoRef: string | null;
};

export type PlanSessionStatus = 'active' | 'completed' | 'abandoned';

/**
 * An in-progress plan for one day, as the trip payload carries it.
 *
 * The trip page draws a resume card from this at first paint, for the same
 * reason `planSupported` travels on the trip: a card that appears a moment
 * after the empty state has already drawn is a flicker, not a feature.
 */
export type PlanSessionSummary = {
  id: string;
  date: DateString;
  status: PlanSessionStatus;
  /** The effective ask, trip taste or this day's override. */
  ask: string;
  picks: PlanPick[];
};

/** What the client sends to deal a hand of cards. */
export type SuggestRequest = {
  tripId: string;
  date: DateString;
  /**
   * The day's ask. Absent means "use the trip's taste", which is the path the
   * trip page takes when it skips the intent screen.
   */
  ask?: string;
  /** Resume or re-ask within an existing session rather than starting one. */
  sessionId?: string;
};

/** What the client sends to sequence the picks into a day. */
export type ArrangeRequest = {
  tripId: string;
  date: DateString;
  sessionId: string;
  placeIds: string[];
  /** Re-time without resequencing, after a drag. */
  lockedOrder?: boolean;
};
