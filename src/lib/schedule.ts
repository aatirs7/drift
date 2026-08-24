import type { DateString, TimeString, Trip, TripItem } from '@/data/types';
import { isTransit } from '@/data/types';
import { addDays, daysBetween } from './dates';
import { itemsForDate, tripDates, tripLengthDays, tripName } from './trips';

/**
 * What Drift would notify you about, as plain data.
 *
 * Deliberately pure and free of expo-notifications. The trigger matrix is the
 * part worth getting right and the part worth reading, so it lives on its own,
 * takes `now` as an argument, and returns a list. src/lib/notifications.ts is
 * the thin layer that hands the result to iOS.
 *
 * THE TIMEZONE RULE, applied
 *
 * Displayed times are never converted. These are not displayed times: they are
 * the real moments at which a wall clock time occurs, which is the one thing a
 * scheduler genuinely needs a zone for.
 *
 * Which zone depends on where the user is standing at that point in the story,
 * and the two cases are genuinely different:
 *
 * - Before departure the user is at home. A reminder the evening before a trip
 *   has to arrive in their evening, not the destination's, or a Kyoto trip
 *   wakes a traveller in Virginia at four in the morning. These use device
 *   local time.
 * - During the trip the user is at the destination. The morning summary and
 *   item reminders are anchored to destination-local time, because by then
 *   that is the clock they are living on.
 */

/** A notification, ready to be handed to the OS. */
export type PlannedNotification = {
  /** Stable across recomputes, so the same event is the same notification. */
  id: string;
  title: string;
  body: string;
  /** The real moment it fires. */
  at: Date;
  /** Set when the entry is about one specific item. */
  itemId?: string;
};

/** Hours and minutes of the fixed daily triggers. */
const EVE_HOUR = 18;
const MORNING_HOUR = 8;

/** How far ahead of a departure the transit reminder lands. */
const DEPARTURE_LEAD_MINUTES = 3 * 60;

/** How far ahead of an ordinary timed item its reminder lands. */
const ITEM_LEAD_MINUTES = 45;

/**
 * Above this many timed items in a day, the per item reminders are dropped.
 *
 * A packed day would otherwise buzz eight times, which trains people to ignore
 * the notification that mattered. The morning summary already covers the day.
 */
const BUSY_DAY_ITEMS = 6;

/**
 * A wall clock time in a given zone, as a real moment.
 *
 * Works by asking what the candidate instant looks like in the target zone and
 * correcting by the difference, which is what makes it right across a DST
 * boundary without a timezone library.
 */
function zonedTime(
  date: DateString,
  hour: number,
  minute: number,
  timezone: string | null
): Date {
  const naive = Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
    hour,
    minute
  );

  if (!timezone) {
    // No zone resolved for this trip. Device local is the honest fallback: it
    // is at least the clock the user can see.
    const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
    return new Date(y, m - 1, d, hour, minute);
  }

  try {
    const guess = new Date(naive);
    const asSeen = new Date(guess.toLocaleString('en-US', { timeZone: timezone }));
    const utcView = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }));
    return new Date(naive + (utcView.getTime() - asSeen.getTime()));
  } catch {
    const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
    return new Date(y, m - 1, d, hour, minute);
  }
}

/** Device local wall clock time, for the pre-trip notifications. */
function deviceTime(date: DateString, hour: number, minute: number): Date {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute);
}

function parseTime(time: TimeString): { hour: number; minute: number } | null {
  if (!time) return null;
  const [h, m] = time.split(':').map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) return null;
  return { hour: h, minute: m };
}

function minus(at: Date, minutes: number): Date {
  return new Date(at.getTime() - minutes * 60000);
}

/** Items of a day that have a time, in order. */
function timedItems(items: TripItem[], tripId: string, date: DateString): TripItem[] {
  return itemsForDate(items, tripId, date).filter((item) => Boolean(item.time));
}

/**
 * The whole schedule, for every trip that has not finished.
 *
 * Nothing is planned for a past trip, and nothing already in the past is
 * returned, so the caller can schedule the result verbatim.
 */
export function planNotifications(
  trips: Trip[],
  items: TripItem[],
  now: Date,
  today: DateString
): PlannedNotification[] {
  const planned: PlannedNotification[] = [];

  for (const trip of trips) {
    // Past trips get nothing at all.
    if (trip.endDate < today) continue;

    const departure = planDeparture(trip, items, today);

    planned.push(...planEve(trip, items, today));
    planned.push(...departure);
    // The departure item is excluded from the in-trip reminders, which are on
    // destination time. It already has one, on the clock the user is actually
    // standing on. See planInTrip.
    planned.push(...planInTrip(trip, items, today, departure[0]?.itemId));
  }

  // A notification whose moment has already gone cannot be scheduled, and a
  // notification exactly now is noise.
  return planned.filter((entry) => entry.at.getTime() > now.getTime());
}

/**
 * The evening before departure, at 18:00 device local.
 *
 * Device local, not destination local. The user is still at home the night
 * before, and this is the notification most likely to arrive while they are
 * asleep if that is got wrong.
 */
function planEve(trip: Trip, items: TripItem[], today: DateString): PlannedNotification[] {
  if (trip.startDate <= today) return [];

  const eve = addDays(trip.startDate, -1);
  const count = items.filter((item) => item.tripId === trip.id).length;
  const days = tripLengthDays(trip);

  // "12 days, 4 items planned", dropping the half that would read zero.
  const parts = [`${days} ${days === 1 ? 'day' : 'days'}`];
  if (count > 0) parts.push(`${count} ${count === 1 ? 'item' : 'items'} planned`);

  return [
    {
      id: `${trip.id}:eve`,
      title: `${trip.city} tomorrow`,
      body: parts.join(', '),
      at: deviceTime(eve, EVE_HOUR, 0),
    },
  ];
}

/**
 * Three hours before the first departure of the first day.
 *
 * Device local for the same reason as the eve notification: the user has not
 * left yet. `depTime` is read in preference to the item's own time, because
 * the item's time is only what the itinerary sorts by.
 */
function planDeparture(
  trip: Trip,
  items: TripItem[],
  today: DateString
): PlannedNotification[] {
  if (trip.startDate < today) return [];

  const first = timedItems(items, trip.id, trip.startDate).find((item) => isTransit(item.type));
  if (!first) return [];

  const depTime = first.meta?.depTime || first.time;
  const at = parseTime(depTime);
  if (!at) return [];

  const meta = first.meta;
  const route = meta?.from && meta?.to ? `${meta.from} to ${meta.to}` : null;

  return [
    {
      id: `${trip.id}:departure`,
      title: `${first.title} at ${depTime}`,
      body: route ?? first.subtitle,
      at: minus(deviceTime(trip.startDate, at.hour, at.minute), DEPARTURE_LEAD_MINUTES),
      itemId: first.id,
    },
  ];
}

/**
 * Everything that happens once the trip has started, on destination-local time.
 *
 * A morning summary on every day that has something planned, plus a reminder
 * before each timed item unless the day is too busy to be worth it.
 */
function planInTrip(
  trip: Trip,
  items: TripItem[],
  today: DateString,
  departureItemId?: string
): PlannedNotification[] {
  const planned: PlannedNotification[] = [];
  const total = tripLengthDays(trip);

  for (const date of tripDates(trip)) {
    if (date < today) continue;

    const timed = timedItems(items, trip.id, date);
    const all = itemsForDate(items, trip.id, date);
    if (all.length === 0) continue;

    const dayNumber = daysBetween(trip.startDate, date) + 1;
    const first = all[0];

    // No summary on departure day.
    //
    // 08:00 at the destination is the evening before back home, so a "Day 1"
    // summary would land an hour after the eve notification and before the
    // user has gone anywhere. Departure day is already covered twice, by the
    // eve notification and by the departure reminder.
    if (date > trip.startDate) {
      planned.push({
        id: `${trip.id}:morning:${date}`,
        title: `Day ${dayNumber} of ${total} in ${trip.city}`,
        // The first thing happening, which is what the morning question
        // actually is. An untimed first item still names itself.
        body: first ? [first.time, first.title].filter(Boolean).join(' ') : tripName(trip),
        at: zonedTime(date, MORNING_HOUR, 0, trip.timezone),
      });
    }

    // A day this full is covered by its summary. Reminding separately for
    // each of eight items is how people turn notifications off.
    if (timed.length > BUSY_DAY_ITEMS) continue;

    for (const item of timed) {
      // The departure already has its own reminder, on device time. A second
      // one on destination time would fire in the middle of the user's night,
      // because they have not left yet.
      if (item.id === departureItemId) continue;

      const at = parseTime(item.time);
      if (!at) continue;

      planned.push({
        id: `${trip.id}:item:${item.id}`,
        title: item.title,
        body: [item.time, item.subtitle].filter(Boolean).join(' · '),
        at: minus(zonedTime(date, at.hour, at.minute, trip.timezone), ITEM_LEAD_MINUTES),
      });
    }
  }

  return planned;
}
