// These mirror the Phase 2 Drizzle schema so moving from seed data to the API
// is a data source swap, not a rewrite.
//
// Trip status, day counts and countdowns are always derived from dates, never
// stored. See src/lib/trips.ts.

import type { ImageSourcePropType } from 'react-native';

export type ItemType = 'flight' | 'train' | 'hotel' | 'food' | 'activity' | 'other';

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
  credit?: HeroCredit;
};

/**
 * The structured fields an item may carry, beyond its title and subtitle.
 *
 * All optional. Structure is what a user chose to tell us, not a form they had
 * to complete, and every screen has to render correctly with none of it.
 */
export type ItemMeta = {
  /** Transit only. Origin and destination, for example CPH and KIX. */
  from?: string;
  to?: string;
  /** Transit only. Flight or service number, for example SK983. */
  code?: string;
  /** Transit only. Departure and arrival. */
  depTime?: TimeString;
  arrTime?: TimeString;
  /** Anything with a place. */
  address?: string;
  /** Booking reference, shown as is. */
  confirmation?: string;
};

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
};

export type TripDocument = {
  id: string;
  tripId: string;
  title: string;
  subtitle: string;
};

export type TripStatus = 'past' | 'current' | 'upcoming';
