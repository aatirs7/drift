// These mirror the Phase 2 Drizzle schema so moving from seed data to the API
// is a data source swap, not a rewrite.
//
// Trip status, day counts and countdowns are always derived from dates, never
// stored. See src/lib/trips.ts.
//
// THE TIMEZONE RULE
//
// Every time and date here is destination-local and naive. Nothing in the app
// converts one. "15:19" on a Kyoto trip reads 15:19 on a phone in Kyoto and
// 15:19 on a phone in Virginia, because it is a fact about the trip and not
// about the reader.
//
// `Trip.timezone` is the single exception, and it is not a display value. It
// exists so a wall clock time can be turned into a real moment for scheduling
// a notification. Formatting anything through it is a bug. See
// src/lib/schedule.ts for the only legitimate use.

import type { ImageSourcePropType } from 'react-native';

import type { PlanSessionSummary } from './planBlocks';

export type ItemType = 'flight' | 'train' | 'hotel' | 'food' | 'activity' | 'other';

/**
 * Where an item came from. Provenance only: a suggested item is an ordinary
 * item everywhere in the UI, and nothing may render it differently.
 */
export type ItemSource = 'manual' | 'parsed' | 'suggested';

/** Dates are plain YYYY-MM-DD, compared lexically to sidestep timezone drift. */
export type DateString = string;

/** Times are plain 24 hour HH:MM. */
export type TimeString = string;

/**
 * Unsplash requires the photographer and Unsplash to be credited and linked
 * wherever the photo appears. Present only for fetched photos, absent for
 * bundled ones.
 */
export type HeroCredit = {
  authorName: string;
  authorUrl: string;
};

export type Trip = {
  id: string;
  city: string;
  country: string;
  startDate: DateString;
  endDate: DateString;
  /** A remote URL from the API, or a bundled asset when offline. */
  hero: ImageSourcePropType;
  /**
   * Whether the planner can verify venues here. False hides its entry points
   * rather than offering a button whose only outcome is an apology.
   */
  planSupported?: boolean;
  /**
   * What kind of trip this is, in the traveller's own words.
   *
   * Captured at creation and sent to the planner as context for every day it
   * ever plans. Null or empty means the question was never answered, which is
   * an ordinary state: the planner then asks for that day's intent first
   * instead of assuming one, and goes straight to cards when it can.
   *
   * Required rather than optional so every construction site has to say what
   * it means. Seed trips say null.
   */
  taste: string | null;
  /**
   * Plans left in progress, one per day at most.
   *
   * Empty for every trip that has none, so the day body can ask this without
   * a second request and without a nullable check at the call site.
   */
  planSessions: PlanSessionSummary[];
  credit?: HeroCredit;
  /**
   * IANA zone for the destination, for example Asia/Tokyo.
   *
   * Scheduling only. Read THE TIMEZONE RULE above. Null when the destination
   * could not be geocoded, in which case scheduling falls back to device
   * local rather than guessing.
   */
  timezone: string | null;
};

/**
 * The structured fields an item may carry, beyond its title and subtitle.
 *
 * All optional. Structure is what a user chose to tell us, not a form they had
 * to complete, and every screen has to render correctly with none of it.
 * Times here are destination-local and naive, exactly like `time`.
 */
export type ItemMeta = {
  /** Transit only. Origin and destination, for example CPH and KIX. */
  from?: string;
  to?: string;
  /** Transit only. Flight or service number, for example SK983. */
  code?: string;
  /**
   * Transit only. Departure and arrival.
   *
   * Distinct from `time`, which is only what the itinerary sorts by. The
   * departure notification reads this, so an item whose `time` was set to a
   * check in reminder still notifies against the real departure.
   */
  depTime?: TimeString;
  arrTime?: TimeString;
  /** Anything with a place. What the Maps handoff would open. */
  address?: string;
  /** Booking reference, shown as is. */
  confirmation?: string;
};

/** The types that move you somewhere, and so carry transit meta. */
export const TRANSIT_TYPES: ItemType[] = ['flight', 'train'];

export function isTransit(type: ItemType): boolean {
  return TRANSIT_TYPES.includes(type);
}

export type TripItem = {
  id: string;
  tripId: string;
  date: DateString;
  time: TimeString;
  type: ItemType;
  title: string;
  subtitle: string;
  sortOrder: number;
  meta?: ItemMeta | null;
  placeId?: string | null;
  source?: ItemSource;
};

export type TripDocument = {
  id: string;
  tripId: string;
  title: string;
  subtitle: string;
  /** The blob URL. Null on a row that predates attachments. */
  fileUrl: string | null;
  /** Mime type and byte size as reported by the upload. */
  fileType: string | null;
  fileSize: number | null;
};

export type TripStatus = 'past' | 'current' | 'upcoming';
