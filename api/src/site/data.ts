import type { IconName } from './icons';

/**
 * The data the showcases render.
 *
 * Copied from the app's seed set (src/data/seed.ts in the app repo) so the
 * page shows the same Kyoto day a reviewer sees in the demo build. It is
 * display data, not a fixture, and nothing else reads it.
 */

export type Row = {
  icon: IconName;
  title: string;
  subtitle: string;
  time: string;
};

/** Kyoto, Sep 15 2026, the day the reference screenshots use. */
export const KYOTO_DAY: Row[] = [
  {
    icon: 'coffee',
    title: 'Breakfast at Kurasu',
    subtitle: 'Specialty coffee, Higashiyama',
    time: '08:00',
  },
  {
    icon: 'train',
    title: 'Train to Arashiyama',
    subtitle: 'Hankyu Kyoto Line, Reserved seats',
    time: '09:15',
  },
  {
    icon: 'landmark',
    title: 'Tenryu-ji Temple',
    subtitle: 'Garden admission, 2 guests',
    time: '10:30',
  },
  {
    icon: 'coffee',
    title: 'Lunch at Arashiyama Yoshimura',
    subtitle: 'Soba, walk in only',
    time: '12:45',
  },
];

export const KYOTO_DAY_LABEL = 'TUE, SEP 15';

/** The week the strip shows: Sep 13 to 19, with the trip running 13 to 24. */
export const WEEK = [
  { weekday: 'Sun', day: 13, inRange: true },
  { weekday: 'Mon', day: 14, inRange: true },
  { weekday: 'Tue', day: 15, inRange: true, selected: true },
  { weekday: 'Wed', day: 16, inRange: true },
  { weekday: 'Thu', day: 17, inRange: true },
  { weekday: 'Fri', day: 18, inRange: true },
  { weekday: 'Sat', day: 19, inRange: true },
] as const;

/** The ticket showcase. Held back by features.transitCard until the app ships it. */
export const TICKET = {
  code: 'SK 926',
  airline: 'SAS',
  from: 'IAD',
  fromCity: 'Washington Dulles',
  fromTime: '17:35',
  to: 'CPH',
  toCity: 'Copenhagen',
  toTime: '07:20',
  util: [
    { label: 'TERMINAL', value: 'A' },
    { label: 'SEATS', value: '14A, 14C' },
    { label: 'REF', value: 'QK7ZP2' },
  ],
} as const;
