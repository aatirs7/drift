import type { DateString, TimeString } from '@/data/types';

// Fixed name tables rather than toLocaleDateString, so screenshots are
// deterministic across machines and locales.
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Two letter forms, for the calendar weekday header row. */
export const WEEKDAYS_MIN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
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

export function year(date: DateString): number {
  return parseDate(date).getFullYear();
}

/** The first day of the month containing `date`. */
export function startOfMonth(date: DateString): DateString {
  const d = parseDate(date);
  return toDateString(new Date(d.getFullYear(), d.getMonth(), 1));
}

/** Shifts by whole months, clamping to the first of the month. */
export function addMonths(date: DateString, months: number): DateString {
  const d = parseDate(date);
  return toDateString(new Date(d.getFullYear(), d.getMonth() + months, 1));
}

export function daysInMonth(date: DateString): number {
  const d = parseDate(date);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

/** Whole months from the month of `a` to the month of `b`. */
export function monthsBetween(a: DateString, b: DateString): number {
  const from = parseDate(a);
  const to = parseDate(b);
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
}

/** "October 2024" */
export function formatMonthYear(date: DateString): string {
  return `${monthLong(date)} ${year(date)}`;
}

/** "Oct 22, 2024" */
export function formatMediumDate(date: DateString): string {
  return `${monthShort(date)} ${dayOfMonth(date)}, ${year(date)}`;
}

/** A 24 hour HH:MM string for a Date, which is what the API stores. */
export function toTimeString(date: Date): TimeString {
  const h = `${date.getHours()}`.padStart(2, '0');
  const m = `${date.getMinutes()}`.padStart(2, '0');
  return `${h}:${m}`;
}

/** Parses HH:MM onto today's date, for seeding the native time picker. */
export function parseTime(time: TimeString): Date {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
}
