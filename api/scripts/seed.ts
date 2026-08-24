// Seeds the database with the Phase 1 trips, then fetches a hero photo per
// destination from Unsplash.
//
// Run: npm run db:seed
//
// Env comes from .env.local via node --env-file, which is loaded before any
// import runs. Calling dotenv inside this file would be too late: ESM hoists
// the db import above it.
//
// Idempotent. It clears the owner's existing rows first, so rerunning gives a
// clean known state rather than duplicates.

import { eq } from 'drizzle-orm';

import { db } from '../src/db/client';
import { documents, tripItems, trips, users } from '../src/db/schema';
import { DEFAULT_USER_ID } from '../src/lib/auth';
import { findHeroPhoto } from '../src/lib/unsplash';

type SeedTrip = {
  id: string;
  city: string;
  country: string;
  startDate: string;
  endDate: string;
};

const TRIPS: SeedTrip[] = [
  { id: 'kyoto', city: 'Kyoto', country: 'Japan', startDate: '2026-09-13', endDate: '2026-09-24' },
  { id: 'tromso', city: 'Tromso', country: 'Norway', startDate: '2026-11-03', endDate: '2026-11-09' },
  { id: 'vancouver', city: 'Vancouver', country: 'Canada', startDate: '2026-12-11', endDate: '2026-12-17' },
  { id: 'copenhagen', city: 'Copenhagen', country: 'Denmark', startDate: '2027-01-16', endDate: '2027-01-21' },
  { id: 'porto', city: 'Porto', country: 'Portugal', startDate: '2027-02-24', endDate: '2027-03-02' },
  { id: 'taipei', city: 'Taipei', country: 'Taiwan', startDate: '2026-05-08', endDate: '2026-05-17' },
  { id: 'naples', city: 'Naples', country: 'Italy', startDate: '2026-04-11', endDate: '2026-04-19' },
  { id: 'reykjavik', city: 'Reykjavik', country: 'Iceland', startDate: '2026-02-21', endDate: '2026-02-26' },
  { id: 'seville', city: 'Seville', country: 'Spain', startDate: '2025-11-14', endDate: '2025-11-20' },
  { id: 'florence', city: 'Florence', country: 'Italy', startDate: '2025-09-26', endDate: '2025-10-02' },
];

type SeedItem = {
  id: string;
  tripId: string;
  date: string;
  time: string;
  type: 'flight' | 'train' | 'hotel' | 'food' | 'activity' | 'other';
  title: string;
  subtitle: string;
  sortOrder: number;
};

const ITEMS: SeedItem[] = [
  { id: 'k1', tripId: 'kyoto', date: '2026-09-13', time: '11:40', type: 'flight', title: 'Flight to Osaka', subtitle: 'JAL, 2 passengers, JL 44', sortOrder: 0 },
  { id: 'k2', tripId: 'kyoto', date: '2026-09-13', time: '14:05', type: 'train', title: 'Haruka to Kyoto', subtitle: 'JR West, Reserved seats', sortOrder: 1 },
  { id: 'k3', tripId: 'kyoto', date: '2026-09-13', time: '16:00', type: 'hotel', title: 'Hotel check-in', subtitle: 'The Thousand Kyoto, 1 room, 2 guests', sortOrder: 2 },
  { id: 'k4', tripId: 'kyoto', date: '2026-09-14', time: '09:30', type: 'activity', title: 'Fushimi Inari Taisha', subtitle: 'Early walk, Southern Higashiyama', sortOrder: 0 },
  { id: 'k5', tripId: 'kyoto', date: '2026-09-14', time: '13:00', type: 'food', title: 'Lunch at Honke Owariya', subtitle: 'Soba, no reservation', sortOrder: 1 },
  { id: 'k6', tripId: 'kyoto', date: '2026-09-15', time: '08:00', type: 'food', title: 'Breakfast at Kurasu', subtitle: 'Specialty coffee, Higashiyama', sortOrder: 0 },
  { id: 'k7', tripId: 'kyoto', date: '2026-09-15', time: '09:15', type: 'train', title: 'Train to Arashiyama', subtitle: 'Hankyu Kyoto Line, Reserved seats', sortOrder: 1 },
  { id: 'k8', tripId: 'kyoto', date: '2026-09-15', time: '10:30', type: 'activity', title: 'Tenryu-ji Temple', subtitle: 'Garden admission, 2 guests', sortOrder: 2 },
  { id: 'k9', tripId: 'kyoto', date: '2026-09-15', time: '12:45', type: 'food', title: 'Lunch at Arashiyama Yoshimura', subtitle: 'Soba reservation, 2 guests', sortOrder: 3 },
  { id: 'k10', tripId: 'kyoto', date: '2026-09-16', time: '10:00', type: 'activity', title: 'Nishiki Market food tour', subtitle: 'North entrance, 2 guests', sortOrder: 0 },
  { id: 'k11', tripId: 'kyoto', date: '2026-09-16', time: '19:30', type: 'food', title: 'Dinner at Gion Karyo', subtitle: 'Kaiseki, 2 guests', sortOrder: 1 },
  { id: 'k12', tripId: 'kyoto', date: '2026-09-18', time: '08:45', type: 'train', title: 'Day trip to Nara', subtitle: 'Kintetsu Limited Express', sortOrder: 0 },

  { id: 't1', tripId: 'tromso', date: '2026-11-03', time: '13:10', type: 'flight', title: 'Flight to Tromso', subtitle: 'SAS, 2 passengers, SK 4416', sortOrder: 0 },
  { id: 't2', tripId: 'tromso', date: '2026-11-03', time: '16:30', type: 'hotel', title: 'Hotel check-in', subtitle: 'Clarion The Edge, 1 room, 2 guests', sortOrder: 1 },
  { id: 't3', tripId: 'tromso', date: '2026-11-04', time: '18:00', type: 'activity', title: 'Northern lights chase', subtitle: 'Small group, 2 guests', sortOrder: 0 },

  { id: 'v1', tripId: 'vancouver', date: '2026-12-11', time: '09:25', type: 'flight', title: 'Flight to Vancouver', subtitle: 'Air Canada, 2 passengers, AC 855', sortOrder: 0 },
  { id: 'v2', tripId: 'vancouver', date: '2026-12-11', time: '15:00', type: 'hotel', title: 'Hotel check-in', subtitle: 'Rosewood Hotel Georgia, 1 room', sortOrder: 1 },

  { id: 'c1', tripId: 'copenhagen', date: '2027-01-16', time: '15:19', type: 'flight', title: 'Flight to Copenhagen', subtitle: 'SAS, 2 passengers, SK 682', sortOrder: 0 },
  { id: 'c2', tripId: 'copenhagen', date: '2027-01-16', time: '18:40', type: 'hotel', title: 'Hotel check-in', subtitle: 'Hotel Sanders, 1 room, 2 guests', sortOrder: 1 },

  { id: 'p1', tripId: 'porto', date: '2027-02-24', time: '10:05', type: 'flight', title: 'Flight to Porto', subtitle: 'TAP, 2 passengers, TP 1926', sortOrder: 0 },
];

const DOCUMENTS = [
  { id: 'd1', tripId: 'kyoto', title: 'Hotel confirmation', subtitle: 'The Thousand Kyoto, Sep 13-19' },
  { id: 'd2', tripId: 'kyoto', title: 'Train reservations', subtitle: 'JR West, 4 legs' },
  { id: 'd3', tripId: 'tromso', title: 'Hotel confirmation', subtitle: 'Clarion The Edge, Nov 3-9' },
];

async function main() {
  console.log('seeding as owner', DEFAULT_USER_ID);

  await db.insert(users).values({ id: DEFAULT_USER_ID }).onConflictDoNothing();
  // Items and documents cascade, so clearing trips clears everything.
  await db.delete(trips).where(eq(trips.userId, DEFAULT_USER_ID));

  const hasKey = Boolean(process.env.UNSPLASH_ACCESS_KEY);
  console.log(hasKey ? 'fetching hero photos from Unsplash' : 'no Unsplash key, skipping heroes');

  for (const trip of TRIPS) {
    const photo = hasKey ? await findHeroPhoto(trip.city, trip.country) : null;
    await db.insert(trips).values({
      ...trip,
      userId: DEFAULT_USER_ID,
      heroImageUrl: photo?.imageUrl ?? null,
      heroPhotoId: photo?.photoId ?? null,
      heroAuthorName: photo?.authorName ?? null,
      heroAuthorUrl: photo?.authorUrl ?? null,
      heroIsCustom: 0,
    });
    console.log(
      `  ${trip.city.padEnd(11)} ${photo ? `photo by ${photo.authorName}` : 'no photo'}`
    );
  }

  await db.insert(tripItems).values(ITEMS.map((item) => ({ ...item })));
  await db.insert(documents).values(DOCUMENTS.map((doc) => ({ ...doc, fileUrl: null })));

  console.log(`\n${TRIPS.length} trips, ${ITEMS.length} items, ${DOCUMENTS.length} documents`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
