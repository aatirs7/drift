import type { DateString, Trip, TripItem, TripStatus } from '@/data/types';
import {
  addDays,
  daysBetween,
  dayOfMonth,
  formatCompactDate,
  formatLongDate,
  formatShortDate,
  monthShort,
  weekdayLong,
} from './dates';

/** Derived, never stored. */
export function tripStatus(trip: Trip, today: DateString): TripStatus {
  if (today < trip.startDate) return 'upcoming';
  if (today > trip.endDate) return 'past';
  return 'current';
}

/** Inclusive length. Sep 13 to Sep 24 is 12 days. */
export function tripLengthDays(trip: Trip): number {
  return daysBetween(trip.startDate, trip.endDate) + 1;
}

/** 1 based day index within the trip. */
export function dayOfTrip(trip: Trip, today: DateString): number {
  return daysBetween(trip.startDate, today) + 1;
}

export function daysToDeparture(trip: Trip, today: DateString): number {
  return daysBetween(today, trip.startDate);
}

/** Every date in the trip, start through end inclusive. */
export function tripDates(trip: Trip): DateString[] {
  const out: DateString[] = [];
  for (let i = 0; i < tripLengthDays(trip); i++) out.push(addDays(trip.startDate, i));
  return out;
}

/** The current trip if there is one, otherwise the soonest upcoming trip. */
export function featuredTrip(trips: Trip[], today: DateString): Trip | undefined {
  const current = trips.find((t) => tripStatus(t, today) === 'current');
  if (current) return current;
  return upcomingTrips(trips, today)[0];
}

export function upcomingTrips(trips: Trip[], today: DateString): Trip[] {
  return trips
    .filter((t) => tripStatus(t, today) === 'upcoming')
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function pastTrips(trips: Trip[], today: DateString): Trip[] {
  return trips
    .filter((t) => tripStatus(t, today) === 'past')
    .sort((a, b) => b.endDate.localeCompare(a.endDate));
}

export function tripName(trip: Trip): string {
  return `${trip.city}, ${trip.country}`;
}

const ARROW = '›';
/** The app's separator glyph, between a place and its meta. */
export const DOT = '·';

/** "Fri, Oct 3  >  Mon, Oct 12  .  10 Days" with the glyphs from the images. */
export function formatTripRange(trip: Trip): string {
  const nights = tripLengthDays(trip);
  return [
    formatShortDate(trip.startDate),
    ARROW,
    formatShortDate(trip.endDate),
    DOT,
    `${nights} Days`,
  ].join('  ');
}

/** "SEP 13 - 24", or "SEP 28 - OCT 4" when the trip straddles a month. */
export function formatRangeLabel(trip: Trip): string {
  const from = `${monthShort(trip.startDate)} ${dayOfMonth(trip.startDate)}`;
  const sameMonth = monthShort(trip.startDate) === monthShort(trip.endDate);
  const to = sameMonth
    ? `${dayOfMonth(trip.endDate)}`
    : `${monthShort(trip.endDate)} ${dayOfMonth(trip.endDate)}`;
  return `${from} - ${to}`;
}

/**
 * The stacked date block on the right of a hero title.
 * Current trip: "Today" over "Tue, September 15".
 * Future trip:  "Sep 15" over "Tuesday".
 */
export function stackedDate(today: DateString, status: TripStatus): [string, string] {
  if (status === 'current') return ['Today', formatLongDate(today)];
  return [formatCompactDate(today), weekdayLong(today)];
}

/**
 * The dim line under an item title.
 *
 * A structured route wins over free text when there is one. "CPH > KIX, SK983"
 * is what the structured fields exist to produce, and it renders consistently
 * across every item, which a hand typed subtitle cannot. The subtitle is still
 * the fallback and is still shown for everything that has no route, which is
 * most items.
 */
export function itemSubtitle(item: TripItem): string {
  const meta = item.meta;
  if (meta) {
    const route = meta.from && meta.to ? `${meta.from} ${ARROW} ${meta.to}` : null;
    const parts = [route, meta.code].filter(Boolean);
    if (parts.length > 0) return parts.join(', ');
    if (!item.subtitle && meta.address) return meta.address;
  }
  return item.subtitle;
}

/**
 * Time is optional on an item. An untimed item has an empty string, which
 * would sort first lexically, so it is pushed to the end of the day instead.
 */
function byTime(a: TripItem, b: TripItem): number {
  if (!a.time !== !b.time) return a.time ? -1 : 1;
  return a.time.localeCompare(b.time) || a.sortOrder - b.sortOrder;
}

export function itemsForDate(items: TripItem[], tripId: string, date: DateString): TripItem[] {
  return items.filter((i) => i.tripId === tripId && i.date === date).sort(byTime);
}

/** For a future trip, the first booked items so the home screen has content. */
export function firstItems(items: TripItem[], tripId: string, limit: number): TripItem[] {
  return items
    .filter((i) => i.tripId === tripId)
    .sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b))
    .slice(0, limit);
}
