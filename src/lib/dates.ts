import type { DateString } from '@/data/types';

// Fixed name tables rather than toLocaleDateString, so screenshots are
// deterministic across machines and locales.
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MS_PER_DAY = 86400000;

/** Parse YYYY-MM-DD into a local midnight Date. */
export function parseDate(date: DateString): Date {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Today in the device's local timezone, as YYYY-MM-DD.
 *
 * Set PINNED_TODAY to reproduce a specific day, which is how the reference
 * screenshots were taken. Leave it null in shipped builds.
 */
export const PINNED_TODAY: DateString | null = null;

export function todayString(): DateString {
  return PINNED_TODAY ?? toDateString(new Date());
}

export function toDateString(date: Date): DateString {
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** Whole days from `a` to `b`. Negative when `b` is earlier. */
export function daysBetween(a: DateString, b: DateString): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / MS_PER_DAY);
}

export function addDays(date: DateString, days: number): DateString {
  const d = parseDate(date);
  d.setDate(d.getDate() + days);
  return toDateString(d);
}

export function weekdayShort(date: DateString): string {
  return WEEKDAYS_SHORT[parseDate(date).getDay()] ?? '';
}

export function weekdayLong(date: DateString): string {
  return WEEKDAYS_LONG[parseDate(date).getDay()] ?? '';
}

export function monthShort(date: DateString): string {
  return MONTHS_SHORT[parseDate(date).getMonth()] ?? '';
}

export function monthLong(date: DateString): string {
  return MONTHS_LONG[parseDate(date).getMonth()] ?? '';
}

export function dayOfMonth(date: DateString): number {
  return parseDate(date).getDate();
}

/** "Fri, Oct 3" */
export function formatShortDate(date: DateString): string {
  return `${weekdayShort(date)}, ${monthShort(date)} ${dayOfMonth(date)}`;
}

/** "Tue, September 15" */
export function formatLongDate(date: DateString): string {
  return `${weekdayShort(date)}, ${monthLong(date)} ${dayOfMonth(date)}`;
}

/** "Sep 15" */
export function formatCompactDate(date: DateString): string {
  return `${monthShort(date)} ${dayOfMonth(date)}`;
}

/** The Sunday on or before `date`. */
export function startOfWeek(date: DateString): DateString {
  return addDays(date, -parseDate(date).getDay());
}
