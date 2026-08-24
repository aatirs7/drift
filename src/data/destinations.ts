export type Destination = { city: string; country: string };

/**
 * Destination lookup for the Add Trip sheet.
 *
 * TODO: replace with a backend endpoint. The API has no destinations route
 * yet, so this is a local list. It only has to be good enough to pick a city
 * and a country, because the hero photo is resolved server side from those two
 * strings by the Unsplash fetcher in api/src/lib/unsplash.ts. When the route
 * lands, swap the body of searchDestinations for the request and keep the
 * signature, including the promise, so the caller does not change.
 */
const DESTINATIONS: Destination[] = [
  { city: 'Amsterdam', country: 'Netherlands' },
  { city: 'Athens', country: 'Greece' },
  { city: 'Auckland', country: 'New Zealand' },
  { city: 'Bangkok', country: 'Thailand' },
  { city: 'Barcelona', country: 'Spain' },
  { city: 'Berlin', country: 'Germany' },
  { city: 'Buenos Aires', country: 'Argentina' },
  { city: 'Cape Town', country: 'South Africa' },
  { city: 'Chicago', country: 'United States' },
  { city: 'Copenhagen', country: 'Denmark' },
  { city: 'Dubai', country: 'United Arab Emirates' },
  { city: 'Dublin', country: 'Ireland' },
  { city: 'Edinburgh', country: 'Scotland' },
  { city: 'Florence', country: 'Italy' },
  { city: 'Hanoi', country: 'Vietnam' },
  { city: 'Helsinki', country: 'Finland' },
  { city: 'Hong Kong', country: 'China' },
  { city: 'Istanbul', country: 'Turkey' },
  { city: 'Kyoto', country: 'Japan' },
  { city: 'Lisbon', country: 'Portugal' },
  { city: 'London', country: 'United Kingdom' },
  { city: 'Los Angeles', country: 'United States' },
  { city: 'Madrid', country: 'Spain' },
  { city: 'Marrakesh', country: 'Morocco' },
  { city: 'Melbourne', country: 'Australia' },
  { city: 'Mexico City', country: 'Mexico' },
  { city: 'Milan', country: 'Italy' },
  { city: 'Montreal', country: 'Canada' },
  { city: 'Naples', country: 'Italy' },
  { city: 'New York', country: 'United States' },
  { city: 'Osaka', country: 'Japan' },
  { city: 'Oslo', country: 'Norway' },
  { city: 'Paris', country: 'France' },
  { city: 'Porto', country: 'Portugal' },
  { city: 'Prague', country: 'Czechia' },
  { city: 'Reykjavik', country: 'Iceland' },
  { city: 'Rome', country: 'Italy' },
  { city: 'San Francisco', country: 'United States' },
  { city: 'Seoul', country: 'South Korea' },
  { city: 'Singapore', country: 'Singapore' },
  { city: 'Stockholm', country: 'Sweden' },
  { city: 'Sydney', country: 'Australia' },
  { city: 'Taipei', country: 'Taiwan' },
  { city: 'Tokyo', country: 'Japan' },
  { city: 'Toronto', country: 'Canada' },
  { city: 'Tromso', country: 'Norway' },
  { city: 'Vancouver', country: 'Canada' },
  { city: 'Venice', country: 'Italy' },
  { city: 'Vienna', country: 'Austria' },
  { city: 'Zurich', country: 'Switzerland' },
];

const MAX_RESULTS = 5;

/** Prefix matches on the city first, then anything else that contains the query. */
export function searchDestinations(query: string): Destination[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const prefix: Destination[] = [];
  const rest: Destination[] = [];

  for (const destination of DESTINATIONS) {
    const city = destination.city.toLowerCase();
    if (city.startsWith(q)) prefix.push(destination);
    else if (city.includes(q) || destination.country.toLowerCase().startsWith(q)) {
      rest.push(destination);
    }
  }

  return [...prefix, ...rest].slice(0, MAX_RESULTS);
}
