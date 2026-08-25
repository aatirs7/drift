import type { ImageSourcePropType } from 'react-native';

import type { DateString, Trip, TripDocument, TripItem } from './types';

// The bundled fallback dataset.
//
// The API is the source of truth. These rows stay in the bundle so the app
// still shows an itinerary offline, and so the UI is demoable before the API
// is configured. See src/data/store.ts.
//
// TODAY is retained only for reproducing the reference screenshots. Live code
// uses todayString() from src/lib/dates.ts.
export const TODAY: DateString = '2026-09-15';

const heroes = {
  kyoto: require('../../assets/heroes/kyoto.jpg'),
  tromso: require('../../assets/heroes/tromso.jpg'),
  vancouver: require('../../assets/heroes/vancouver.jpg'),
  copenhagen: require('../../assets/heroes/copenhagen.jpg'),
  porto: require('../../assets/heroes/porto.jpg'),
  taipei: require('../../assets/heroes/taipei.jpg'),
  naples: require('../../assets/heroes/naples.jpg'),
  reykjavik: require('../../assets/heroes/reykjavik.jpg'),
  seville: require('../../assets/heroes/seville.jpg'),
  florence: require('../../assets/heroes/florence.jpg'),
};

/**
 * Photos with no destination attached. The empty state rotates through them
 * and onboarding names the three it uses, so reassigning one is a change here
 * and nowhere else.
 */
const unassigned = {
  mountainDusk: require('../../assets/heroes/empty-mountain-dusk.jpg'),
  autumnForest: require('../../assets/heroes/empty-autumn-forest.jpg'),
  blossomNight: require('../../assets/heroes/empty-blossom-night.jpg'),
  alpenglow: require('../../assets/heroes/empty-alpenglow.jpg'),
};

/** The empty state rotates through these. */
export const EMPTY_STATE_HEROES = [
  unassigned.mountainDusk,
  unassigned.autumnForest,
  unassigned.blossomNight,
  unassigned.alpenglow,
];

/** One photo per onboarding slide. The sign in screen reuses the first. */
export const ONBOARDING_HEROES = {
  mountainDusk: unassigned.mountainDusk,
  autumnForest: unassigned.autumnForest,
  blossomNight: unassigned.blossomNight,
};

export const TRIPS: Trip[] = [
  // Current
  { id: 'kyoto', city: 'Kyoto', country: 'Japan', startDate: '2026-09-13', endDate: '2026-09-24', timezone: 'Asia/Tokyo', taste: null, planSessions: [], hero: heroes.kyoto },

  // Upcoming
  { id: 'tromso', city: 'Tromso', country: 'Norway', startDate: '2026-11-03', endDate: '2026-11-09', timezone: 'Europe/Oslo', taste: null, planSessions: [], hero: heroes.tromso },
  { id: 'vancouver', city: 'Vancouver', country: 'Canada', startDate: '2026-12-11', endDate: '2026-12-17', timezone: 'America/Vancouver', taste: null, planSessions: [], hero: heroes.vancouver },
  { id: 'copenhagen', city: 'Copenhagen', country: 'Denmark', startDate: '2027-01-16', endDate: '2027-01-21', timezone: 'Europe/Copenhagen', taste: null, planSessions: [], hero: heroes.copenhagen },
  { id: 'porto', city: 'Porto', country: 'Portugal', startDate: '2027-02-24', endDate: '2027-03-02', timezone: 'Europe/Lisbon', taste: null, planSessions: [], hero: heroes.porto },

  // Past
  { id: 'taipei', city: 'Taipei', country: 'Taiwan', startDate: '2026-05-08', endDate: '2026-05-17', timezone: 'Asia/Taipei', taste: null, planSessions: [], hero: heroes.taipei },
  { id: 'naples', city: 'Naples', country: 'Italy', startDate: '2026-04-11', endDate: '2026-04-19', timezone: 'Europe/Rome', taste: null, planSessions: [], hero: heroes.naples },
  { id: 'reykjavik', city: 'Reykjavik', country: 'Iceland', startDate: '2026-02-21', endDate: '2026-02-26', timezone: 'Atlantic/Reykjavik', taste: null, planSessions: [], hero: heroes.reykjavik },
  { id: 'seville', city: 'Seville', country: 'Spain', startDate: '2025-11-14', endDate: '2025-11-20', timezone: 'Europe/Madrid', taste: null, planSessions: [], hero: heroes.seville },
  { id: 'florence', city: 'Florence', country: 'Italy', startDate: '2025-09-26', endDate: '2025-10-02', timezone: 'Europe/Rome', taste: null, planSessions: [], hero: heroes.florence },
];

export const TRIP_ITEMS: TripItem[] = [
  // Kyoto, arrival day
  { id: 'k1', tripId: 'kyoto', date: '2026-09-13', time: '11:40', type: 'flight', title: 'Flight to Osaka', subtitle: 'JAL, 2 passengers, JL 44', sortOrder: 0 },
  { id: 'k2', tripId: 'kyoto', date: '2026-09-13', time: '14:05', type: 'train', title: 'Haruka to Kyoto', subtitle: 'JR West, Reserved seats', sortOrder: 1 },
  { id: 'k3', tripId: 'kyoto', date: '2026-09-13', time: '16:00', type: 'hotel', title: 'Hotel check-in', subtitle: 'The Thousand Kyoto, 1 room, 2 guests', sortOrder: 2 },

  // Kyoto, Sep 14
  { id: 'k4', tripId: 'kyoto', date: '2026-09-14', time: '09:30', type: 'activity', title: 'Fushimi Inari Taisha', subtitle: 'Early walk, Southern Higashiyama', sortOrder: 0 },
  { id: 'k5', tripId: 'kyoto', date: '2026-09-14', time: '13:00', type: 'food', title: 'Lunch at Honke Owariya', subtitle: 'Soba, no reservation', sortOrder: 1 },

  // Kyoto, Sep 15. The four items from Image 9.
  { id: 'k6', tripId: 'kyoto', date: '2026-09-15', time: '08:00', type: 'food', title: 'Breakfast at Kurasu', subtitle: 'Specialty coffee, Higashiyama', sortOrder: 0 },
  { id: 'k7', tripId: 'kyoto', date: '2026-09-15', time: '09:15', type: 'train', title: 'Train to Arashiyama', subtitle: 'Hankyu Kyoto Line, Reserved seats', sortOrder: 1 },
  { id: 'k8', tripId: 'kyoto', date: '2026-09-15', time: '10:30', type: 'activity', title: 'Tenryu-ji Temple', subtitle: 'Garden admission, 2 guests', sortOrder: 2 },
  { id: 'k9', tripId: 'kyoto', date: '2026-09-15', time: '12:45', type: 'food', title: 'Lunch at Arashiyama Yoshimura', subtitle: 'Soba reservation, 2 guests', sortOrder: 3 },

  // Kyoto, Sep 16
  { id: 'k10', tripId: 'kyoto', date: '2026-09-16', time: '10:00', type: 'activity', title: 'Nishiki Market food tour', subtitle: 'North entrance, 2 guests', sortOrder: 0 },
  { id: 'k11', tripId: 'kyoto', date: '2026-09-16', time: '19:30', type: 'food', title: 'Dinner at Gion Karyo', subtitle: 'Kaiseki, 2 guests', sortOrder: 1 },

  // Kyoto, Sep 18
  { id: 'k12', tripId: 'kyoto', date: '2026-09-18', time: '08:45', type: 'train', title: 'Day trip to Nara', subtitle: 'Kintetsu Limited Express', sortOrder: 0 },

  // Tromso
  { id: 't1', tripId: 'tromso', date: '2026-11-03', time: '13:10', type: 'flight', title: 'Flight to Tromso', subtitle: 'SAS, 2 passengers, SK 4416', sortOrder: 0 },
  { id: 't2', tripId: 'tromso', date: '2026-11-03', time: '16:30', type: 'hotel', title: 'Hotel check-in', subtitle: 'Clarion The Edge, 1 room, 2 guests', sortOrder: 1 },
  { id: 't3', tripId: 'tromso', date: '2026-11-04', time: '18:00', type: 'activity', title: 'Northern lights chase', subtitle: 'Small group, 2 guests', sortOrder: 0 },

  // Vancouver
  { id: 'v1', tripId: 'vancouver', date: '2026-12-11', time: '09:25', type: 'flight', title: 'Flight to Vancouver', subtitle: 'Air Canada, 2 passengers, AC 855', sortOrder: 0 },
  { id: 'v2', tripId: 'vancouver', date: '2026-12-11', time: '15:00', type: 'hotel', title: 'Hotel check-in', subtitle: 'Rosewood Hotel Georgia, 1 room', sortOrder: 1 },

  // Copenhagen
  { id: 'c1', tripId: 'copenhagen', date: '2027-01-16', time: '15:19', type: 'flight', title: 'Flight to Copenhagen', subtitle: 'SAS, 2 passengers, SK 682', sortOrder: 0 },
  { id: 'c2', tripId: 'copenhagen', date: '2027-01-16', time: '18:40', type: 'hotel', title: 'Hotel check-in', subtitle: 'Hotel Sanders, 1 room, 2 guests', sortOrder: 1 },

  // Porto
  { id: 'p1', tripId: 'porto', date: '2027-02-24', time: '10:05', type: 'flight', title: 'Flight to Porto', subtitle: 'TAP, 2 passengers, TP 1926', sortOrder: 0 },
];

/**
 * The seed predates attachments and has no files behind its rows, which is
 * also what a document created before uploads existed looks like.
 */
const NO_FILE = { fileUrl: null, fileType: null, fileSize: null } as const;

export const TRIP_DOCUMENTS: TripDocument[] = [
  { id: 'd1', tripId: 'kyoto', title: 'Hotel confirmation', subtitle: 'The Thousand Kyoto, Sep 13-19', ...NO_FILE },
  { id: 'd2', tripId: 'kyoto', title: 'Train reservations', subtitle: 'JR West, 4 legs', ...NO_FILE },
  { id: 'd3', tripId: 'tromso', title: 'Hotel confirmation', subtitle: 'Clarion The Edge, Nov 3-9', ...NO_FILE },
];

/**
 * Bundled photos used when a trip from the API has no fetched hero, keyed by
 * the seed trip ids. Any other id falls through to `default`.
 */
export const HERO_FALLBACKS: Record<string, ImageSourcePropType | undefined> = heroes;

/** Used when a trip has neither a fetched photo nor a bundled one. */
export const DEFAULT_HERO: ImageSourcePropType = heroes.kyoto;

/** Flip the home screen to the empty state (Images 1 to 3) by using this. */
export const SEED_EMPTY: Trip[] = [];
