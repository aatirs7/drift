export type Destination = { city: string; country: string };

/**
 * Offline fallback for destination search.
 *
 * The real search is GET /destinations, which geocodes globally. This list
 * exists only so that typing into the field still does something when the API
 * is unreachable. It is deliberately short: fifty cities is not a destination
 * database, and treating it as one is what made a search for Brighton come
 * back empty.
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
export function searchLocalDestinations(query: string): Destination[] {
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
