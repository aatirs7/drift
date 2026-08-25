/**
 * The places provider: the only thing in Drift that can vouch for a venue.
 *
 * The planner is allowed to propose a venue only when a provider returned it,
 * so this interface is the trust boundary of the whole feature. Everything
 * behind it is swappable: no route, no prompt and no gate code names a vendor.
 *
 * The provider has not been chosen yet. Google Places, Foursquare and the
 * open alternatives differ enough in pricing and in what may be stored that
 * picking one on a guess would be worse than shipping the stub and picking
 * later with real numbers. Until then `PLACES_PROVIDER` selects the stub,
 * which returns fixed plausible candidates for a handful of cities. That is
 * enough to exercise the gate, the cache and the quota end to end.
 *
 * A real provider goes in its own module and follows the convention the other
 * two upstream clients use (see geocode.ts and weather.ts): a module level
 * ENDPOINT const, the key read lazily inside a helper and never at module
 * scope, locally declared all-optional response types, one try/catch that
 * returns the neutral value, and `cache: 'no-store'` on the fetch. Caching is
 * the caller's job and lives in placeCache.ts, not in the provider.
 *
 * The neutral values are deliberate and are what the failure states in the
 * spec are built on: an unreachable provider yields no candidates, vouches for
 * nothing and knows no travel time, so the gate drops every card and the user
 * gets a note rather than a plan built on guesses.
 *
 * Reuse note: `searchPlaces` takes a category, and 'destination' is one of
 * them, so the trip creation flow can eventually search cities through this
 * same interface instead of growing a second one.
 */

import { googlePlacesProvider } from './placesGoogle';

/** What the caller is looking for. 'destination' is for city search later. */
export const placeCategories = [
  'food',
  'activity',
  'hotel',
  'landmark',
  'destination',
] as const;

export type PlaceCategory = (typeof placeCategories)[number];

/** How someone gets between two places. Not stored on an item, unlike a type. */
export const travelModes = ['walk', 'transit', 'drive'] as const;

export type TravelMode = (typeof travelModes)[number];

/**
 * One candidate venue.
 *
 * `placeId` is the only field the app is guaranteed to be allowed to store
 * long term (Google's terms permit the id and restrict most of the rest), so
 * an accepted card keeps the id and the user visible text, and nothing else
 * from here reaches trip_items.
 *
 * v3 added `area`, `priceLevel`, `ratingCount` and `photoRef` because a
 * suggestion card is browsed rather than approved: the meta line under a card
 * reads "{Area} . Opens {time}", and the detail sheet renders price and
 * rating count. They live on the candidate rather than being fetched per card
 * so that dealing a hand costs one search per category and not one lookup per
 * place.
 */
export type PlaceCandidate = {
  placeId: string;
  name: string;
  address: string;
  category: PlaceCategory;
  /** Neighbourhood or district, for the card's dim meta line. */
  area: string;
  /** Out of 5, or null when the provider has no rating. */
  rating: number | null;
  /** How many ratings that average is built on, or null. */
  ratingCount: number | null;
  /** 0 to 4, rendered as a lit count of four currency marks. Null when unknown. */
  priceLevel: number | null;
  /** Human readable opening hours, for the model to pace a day against. */
  hours: string | null;
  /**
   * Opening hours per weekday, index 0 Sunday to 6 Saturday, null when shut.
   *
   * Carried on the candidate because a text search already returns it, and
   * asking again is a separately billed Place Details call. Verifying twelve
   * candidates used to cost twelve of those, for facts that arrived with the
   * search and were thrown away. Empty when the provider did not say, which is
   * treated as open ended rather than closed.
   */
  hoursByDay: (string | null)[];
  /** Where it is, for estimating travel. Null when the provider did not say. */
  latitude: number | null;
  longitude: number | null;
  /**
   * A provider reference the client resolves through the API, never a URL and
   * never persisted.
   *
   * Null everywhere on the stub, and that is the honest answer rather than a
   * gap: a stock photo matched on a venue's name is not a photo of that venue,
   * and a card that quietly implies otherwise is worse than a card with no
   * photo.
   */
  photoRef: string | null;
};

/** The answer to "is it open that day", plus the hours if it is. */
export type OpenCheck = {
  open: boolean;
  hours: string | null;
};

/**
 * One place in full, for the detail sheet.
 *
 * Fetched live every time the sheet opens and never stored, because a
 * provider's terms generally permit keeping the id and little else. Mirrors
 * PlaceDetail in src/data/planBlocks.ts, which is the client's copy.
 *
 * Every field but the id and the name is nullable, so a thin provider answer
 * gives a shorter sheet rather than a sheet full of dashes.
 */
export type PlaceDetail = {
  placeId: string;
  name: string;
  category: string;
  area: string;
  address: string | null;
  hours: string | null;
  priceLevel: number | null;
  rating: number | null;
  ratingCount: number | null;
  photoRef: string | null;
  /** Up to three, the first being photoRef. Empty when there are none. */
  photoRefs: string[];
  /**
   * The provider's required photo credit, verbatim.
   *
   * A licence term rather than a nicety, exactly like the Unsplash credit line
   * under a hero photo. Null while there is no photo to credit.
   */
  photoAttribution: string | null;
};

export type PlacesProvider = {
  /**
   * Whether this provider can verify venues in a destination at all.
   *
   * The planner's entry points are gated on this, so a button that could only
   * ever return "could not verify places" is never drawn. That is knowable
   * before the tap, and a control that cannot succeed should not be offered.
   *
   * A real provider answers true for anywhere it covers, which in practice is
   * everywhere. The stub answers from its short table, which is what keeps the
   * planner honest while no real provider is wired.
   */
  supportsDestination(near: string): Promise<boolean>;

  /**
   * Candidates for a free text query in a category, near a destination.
   *
   * `near` is the destination as the trip stores it, for example
   * "Kyoto, Japan". Returns an empty array on any failure.
   */
  searchPlaces(
    query: string,
    category: PlaceCategory,
    near: string
  ): Promise<PlaceCandidate[]>;

  /**
   * Whether a place is open on a date. The verification half of the gate.
   *
   * Returns `{ open: false }` when the place is unknown or the provider fails,
   * because an unverifiable venue must never be proposed.
   */
  checkOpen(placeId: string, isoDate: string): Promise<OpenCheck>;

  /**
   * One place in full, by id, or null when it is unknown.
   *
   * The detail sheet is one caller. The arrange phase is the other, and the
   * more important one: picks arrive as bare ids from a session dealt hours
   * earlier, and this is how the server turns an id back into something it can
   * vouch for without re-running the searches that produced it.
   */
  placeDetail(placeId: string): Promise<PlaceDetail | null>;

  /**
   * Minutes from one place to another, or null when unknown.
   *
   * Null is not zero. A caller that cannot get a travel time must pace the day
   * conservatively rather than assume the two places are next door.
   */
  travelTime(
    fromPlaceId: string,
    toPlaceId: string,
    mode: TravelMode
  ): Promise<number | null>;
};

type StubPlace = {
  placeId: string;
  name: string;
  address: string;
  category: PlaceCategory;
  area: string;
  rating: number | null;
  ratingCount: number | null;
  priceLevel: number | null;
  hours: string | null;
  /**
   * ISO weekday numbers the place is shut, 1 is Monday and 7 is Sunday.
   *
   * Real venues close on real days, and a stub where everything is always
   * open would let a broken gate pass its tests.
   */
  closedOn: number[];
  /** Rough minutes on foot from the middle of the city, for travel times. */
  walkFromCentre: number;
};

/**
 * A handful of cities, enough to plan a believable day in each.
 *
 * Keyed on the folded city name, so "Kyoto", "kyoto" and a trip whose country
 * is spelled differently all land on the same set.
 *
 * The areas and price levels are plausible rather than authoritative. They are
 * here so the card meta line and the detail sheet have something real shaped
 * to render while no provider is wired, and they go away with the stub.
 */
const STUB_PLACES: Record<string, StubPlace[]> = {
  kyoto: [
    {
      placeId: 'stub_kyoto_nishiki',
      name: 'Nishiki Market',
      address: '609 Nishidaimonjicho, Nakagyo Ward, Kyoto',
      category: 'food',
      area: 'Nakagyo',
      rating: 4.3,
      ratingCount: 21400,
      priceLevel: 1,
      hours: '09:00 to 18:00',
      closedOn: [3],
      walkFromCentre: 8,
    },
    {
      placeId: 'stub_kyoto_ippudo',
      name: 'Ippudo Nishikikoji',
      address: '653-1 Bantoyacho, Nakagyo Ward, Kyoto',
      category: 'food',
      area: 'Nakagyo',
      rating: 4.1,
      ratingCount: 3120,
      priceLevel: 1,
      hours: '11:00 to 22:00',
      closedOn: [],
      walkFromCentre: 10,
    },
    {
      placeId: 'stub_kyoto_kissa',
      name: 'Kissa Master',
      address: '2 Chome Kawaramachi, Shimogyo Ward, Kyoto',
      category: 'food',
      area: 'Kawaramachi',
      rating: 4.5,
      ratingCount: 860,
      priceLevel: 1,
      hours: '08:00 to 17:00',
      closedOn: [2],
      walkFromCentre: 12,
    },
    {
      placeId: 'stub_kyoto_fushimi',
      name: 'Fushimi Inari Taisha',
      address: '68 Fukakusa Yabunouchicho, Fushimi Ward, Kyoto',
      category: 'landmark',
      area: 'Fushimi',
      rating: 4.7,
      ratingCount: 78300,
      priceLevel: 0,
      hours: 'open 24 hours',
      closedOn: [],
      walkFromCentre: 45,
    },
    {
      placeId: 'stub_kyoto_arashiyama',
      name: 'Arashiyama Bamboo Grove',
      address: 'Ukyo Ward, Kyoto',
      category: 'activity',
      area: 'Arashiyama',
      rating: 4.5,
      ratingCount: 41200,
      priceLevel: 0,
      hours: 'open 24 hours',
      closedOn: [],
      walkFromCentre: 55,
    },
    {
      placeId: 'stub_kyoto_nijo',
      name: 'Nijo Castle',
      address: '541 Nijojocho, Nakagyo Ward, Kyoto',
      category: 'activity',
      area: 'Nijojo',
      rating: 4.4,
      ratingCount: 29800,
      priceLevel: 2,
      hours: '08:45 to 17:00',
      closedOn: [2],
      walkFromCentre: 25,
    },
    {
      placeId: 'stub_kyoto_hoshinoya',
      name: 'Hoshinoya Kyoto',
      address: '11-2 Arashiyama Genrokuzancho, Nishikyo Ward, Kyoto',
      category: 'hotel',
      area: 'Arashiyama',
      rating: 4.8,
      ratingCount: 640,
      priceLevel: 4,
      hours: 'check in from 15:00',
      closedOn: [],
      walkFromCentre: 50,
    },
  ],
  tokyo: [
    {
      placeId: 'stub_tokyo_tsuta',
      name: 'Sobahouse Tsuta',
      address: '2 Chome-2-1 Sugamo, Toshima City, Tokyo',
      category: 'food',
      area: 'Sugamo',
      rating: 4.4,
      ratingCount: 2180,
      priceLevel: 2,
      hours: '11:00 to 16:00',
      closedOn: [3],
      walkFromCentre: 20,
    },
    {
      placeId: 'stub_tokyo_bear',
      name: 'Bear Pond Espresso',
      address: '2 Chome-36-12 Kitazawa, Setagaya City, Tokyo',
      category: 'food',
      area: 'Shimokitazawa',
      rating: 4.3,
      ratingCount: 1240,
      priceLevel: 1,
      hours: '11:00 to 17:30',
      closedOn: [2],
      walkFromCentre: 30,
    },
    {
      placeId: 'stub_tokyo_teamlab',
      name: 'teamLab Borderless',
      address: '1 Chome-2-3 Azabudai, Minato City, Tokyo',
      category: 'activity',
      area: 'Azabudai',
      rating: 4.5,
      ratingCount: 18600,
      priceLevel: 3,
      hours: '10:00 to 21:00',
      closedOn: [4],
      walkFromCentre: 18,
    },
    {
      placeId: 'stub_tokyo_sensoji',
      name: 'Sensoji',
      address: '2 Chome-3-1 Asakusa, Taito City, Tokyo',
      category: 'landmark',
      area: 'Asakusa',
      rating: 4.6,
      ratingCount: 94500,
      priceLevel: 0,
      hours: 'open 24 hours',
      closedOn: [],
      walkFromCentre: 25,
    },
    {
      placeId: 'stub_tokyo_parkhotel',
      name: 'Park Hotel Tokyo',
      address: '1 Chome-7-1 Higashishinbashi, Minato City, Tokyo',
      category: 'hotel',
      area: 'Shiodome',
      rating: 4.4,
      ratingCount: 2960,
      priceLevel: 3,
      hours: 'check in from 15:00',
      closedOn: [],
      walkFromCentre: 12,
    },
  ],
  lisbon: [
    {
      placeId: 'stub_lisbon_time_out',
      name: 'Time Out Market Lisboa',
      address: 'Av. 24 de Julho 49, Lisbon',
      category: 'food',
      area: 'Cais do Sodre',
      rating: 4.4,
      ratingCount: 43800,
      priceLevel: 2,
      hours: '10:00 to 24:00',
      closedOn: [],
      walkFromCentre: 15,
    },
    {
      placeId: 'stub_lisbon_pasteis',
      name: 'Pasteis de Belem',
      address: 'R. de Belem 84, Lisbon',
      category: 'food',
      area: 'Belem',
      rating: 4.5,
      ratingCount: 61200,
      priceLevel: 1,
      hours: '08:00 to 22:00',
      closedOn: [],
      walkFromCentre: 40,
    },
    {
      placeId: 'stub_lisbon_gulbenkian',
      name: 'Calouste Gulbenkian Museum',
      address: 'Av. de Berna 45A, Lisbon',
      category: 'activity',
      area: 'Avenidas Novas',
      rating: 4.7,
      ratingCount: 12400,
      priceLevel: 1,
      hours: '10:00 to 18:00',
      closedOn: [2],
      walkFromCentre: 22,
    },
    {
      placeId: 'stub_lisbon_jeronimos',
      name: 'Jeronimos Monastery',
      address: 'Praca do Imperio, Lisbon',
      category: 'landmark',
      area: 'Belem',
      rating: 4.7,
      ratingCount: 52700,
      priceLevel: 1,
      hours: '09:30 to 18:00',
      closedOn: [1],
      walkFromCentre: 42,
    },
    {
      placeId: 'stub_lisbon_valverde',
      name: 'Valverde Hotel',
      address: 'Av. da Liberdade 164, Lisbon',
      category: 'hotel',
      area: 'Avenida da Liberdade',
      rating: 4.7,
      ratingCount: 780,
      priceLevel: 4,
      hours: 'check in from 15:00',
      closedOn: [],
      walkFromCentre: 10,
    },
  ],
  barcelona: [
    {
      placeId: 'stub_barcelona_quimet',
      name: 'Quimet i Quimet',
      address: 'Carrer del Poeta Cabanyes 25, Barcelona',
      category: 'food',
      area: 'Poble Sec',
      rating: 4.4,
      ratingCount: 9100,
      priceLevel: 2,
      hours: '12:00 to 16:00',
      closedOn: [6, 7],
      walkFromCentre: 20,
    },
    {
      placeId: 'stub_barcelona_boqueria',
      name: 'Mercat de la Boqueria',
      address: 'La Rambla 91, Barcelona',
      category: 'food',
      area: 'El Raval',
      rating: 4.5,
      ratingCount: 74600,
      priceLevel: 1,
      hours: '08:00 to 20:30',
      closedOn: [7],
      walkFromCentre: 8,
    },
    {
      placeId: 'stub_barcelona_sagrada',
      name: 'Sagrada Familia',
      address: 'Carrer de Mallorca 401, Barcelona',
      category: 'landmark',
      area: 'Eixample',
      rating: 4.7,
      ratingCount: 189000,
      priceLevel: 2,
      hours: '09:00 to 18:00',
      closedOn: [],
      walkFromCentre: 25,
    },
    {
      placeId: 'stub_barcelona_park_guell',
      name: 'Park Guell',
      address: "Carrer d'Olot 5, Barcelona",
      category: 'activity',
      area: 'Gracia',
      rating: 4.5,
      ratingCount: 118000,
      priceLevel: 2,
      hours: '09:30 to 17:30',
      closedOn: [],
      walkFromCentre: 40,
    },
    {
      placeId: 'stub_barcelona_neri',
      name: 'Hotel Neri',
      address: 'Carrer de Sant Sever 5, Barcelona',
      category: 'hotel',
      area: 'Gothic Quarter',
      rating: 4.6,
      ratingCount: 940,
      priceLevel: 4,
      hours: 'check in from 15:00',
      closedOn: [],
      walkFromCentre: 6,
    },
  ],
  copenhagen: [
    {
      placeId: 'stub_cph_hija',
      name: 'Hija de Sanchez',
      address: 'Slagterboderne 8, Copenhagen',
      category: 'food',
      area: 'Kodbyen',
      rating: 4.4,
      ratingCount: 2470,
      priceLevel: 2,
      hours: '12:00 to 20:00',
      closedOn: [1],
      walkFromCentre: 18,
    },
    {
      placeId: 'stub_cph_atelier',
      name: 'Atelier September',
      address: 'Gothersgade 30, Copenhagen',
      category: 'food',
      area: 'Indre By',
      rating: 4.5,
      ratingCount: 1880,
      priceLevel: 2,
      hours: '08:00 to 16:00',
      closedOn: [],
      walkFromCentre: 10,
    },
    {
      placeId: 'stub_cph_glyptotek',
      name: 'Ny Carlsberg Glyptotek',
      address: 'Dantes Plads 7, Copenhagen',
      category: 'activity',
      area: 'Indre By',
      rating: 4.6,
      ratingCount: 8700,
      priceLevel: 2,
      hours: '10:00 to 18:00',
      closedOn: [1],
      walkFromCentre: 12,
    },
    {
      placeId: 'stub_cph_rundetaarn',
      name: 'Rundetaarn',
      address: 'Kobmagergade 52A, Copenhagen',
      category: 'landmark',
      area: 'Indre By',
      rating: 4.4,
      ratingCount: 14300,
      priceLevel: 1,
      hours: '10:00 to 20:00',
      closedOn: [],
      walkFromCentre: 8,
    },
    {
      placeId: 'stub_cph_sanders',
      name: 'Hotel Sanders',
      address: 'Tordenskjoldsgade 15, Copenhagen',
      category: 'hotel',
      area: 'Indre By',
      rating: 4.7,
      ratingCount: 620,
      priceLevel: 4,
      hours: 'check in from 15:00',
      closedOn: [],
      walkFromCentre: 9,
    },
  ],
  'new york': [
    {
      placeId: 'stub_nyc_katz',
      name: "Katz's Delicatessen",
      address: '205 E Houston St, New York',
      category: 'food',
      area: 'Lower East Side',
      rating: 4.5,
      ratingCount: 58400,
      priceLevel: 2,
      hours: '08:00 to 22:45',
      closedOn: [],
      walkFromCentre: 30,
    },
    {
      placeId: 'stub_nyc_via_carota',
      name: 'Via Carota',
      address: '51 Grove St, New York',
      category: 'food',
      area: 'West Village',
      rating: 4.6,
      ratingCount: 4200,
      priceLevel: 3,
      hours: '11:00 to 23:00',
      closedOn: [],
      walkFromCentre: 25,
    },
    {
      placeId: 'stub_nyc_moma',
      name: 'Museum of Modern Art',
      address: '11 W 53rd St, New York',
      category: 'activity',
      area: 'Midtown',
      rating: 4.6,
      ratingCount: 71900,
      priceLevel: 3,
      hours: '10:30 to 17:30',
      closedOn: [3],
      walkFromCentre: 10,
    },
    {
      placeId: 'stub_nyc_highline',
      name: 'The High Line',
      address: 'New York',
      category: 'landmark',
      area: 'Chelsea',
      rating: 4.7,
      ratingCount: 63100,
      priceLevel: 0,
      hours: '07:00 to 22:00',
      closedOn: [],
      walkFromCentre: 20,
    },
    {
      placeId: 'stub_nyc_ace',
      name: 'Ace Hotel New York',
      address: '20 W 29th St, New York',
      category: 'hotel',
      area: 'NoMad',
      rating: 4.2,
      ratingCount: 3400,
      priceLevel: 3,
      hours: 'check in from 15:00',
      closedOn: [],
      walkFromCentre: 12,
    },
  ],
};

/** The stub's closedOn list as the seven day table a candidate carries. */
function stubHoursByDay(place: StubPlace): (string | null)[] {
  return [0, 1, 2, 3, 4, 5, 6].map((googleDay) => {
    const iso = googleDay === 0 ? 7 : googleDay;
    return place.closedOn.includes(iso) ? null : place.hours;
  });
}

/** Every stub place by id, so checkOpen and travelTime are a lookup. */
const STUB_BY_ID: Record<string, StubPlace> = Object.fromEntries(
  Object.values(STUB_PLACES)
    .flat()
    .map((place) => [place.placeId, place])
);

/** Lowercase and strip accents, the same fold geocode.ts uses. */
function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** The city half of "Kyoto, Japan", folded. */
function cityKey(near: string): string {
  const city = near.split(',')[0] ?? near;
  return fold(city);
}

/** ISO weekday, 1 is Monday and 7 is Sunday, from a YYYY-MM-DD string. */
function isoWeekday(isoDate: string): number {
  const at = new Date(`${isoDate}T00:00:00Z`);
  const day = at.getUTCDay();
  return day === 0 ? 7 : day;
}

/** How well a candidate answers a free text query. Zero means no signal. */
function score(place: StubPlace, query: string): number {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const haystack = fold(`${place.name} ${place.address} ${place.area}`);
  return words.filter((word) => haystack.includes(word)).length;
}

/** One table row as the interface's candidate. The photo is always absent. */
function toCandidate(place: StubPlace): PlaceCandidate {
  return {
    placeId: place.placeId,
    name: place.name,
    address: place.address,
    category: place.category,
    area: place.area,
    rating: place.rating,
    ratingCount: place.ratingCount,
    priceLevel: place.priceLevel,
    hours: place.hours,
    hoursByDay: stubHoursByDay(place),
    latitude: null,
    longitude: null,
    photoRef: null,
  };
}

/**
 * The stub provider.
 *
 * Every answer is derived from the table above, so it is deterministic: the
 * same query on the same date gives the same candidates, which is what makes
 * the gate testable. Cities outside the table simply have no candidates, and
 * the planner then proposes nothing rather than inventing somewhere.
 */
export const stubPlacesProvider: PlacesProvider = {
  async supportsDestination(near) {
    return (STUB_PLACES[cityKey(near)] ?? []).length > 0;
  },

  async searchPlaces(query, category, near) {
    const places = STUB_PLACES[cityKey(near)] ?? [];
    const inCategory = places.filter((place) => place.category === category);
    // Landmarks are activities as far as an itinerary is concerned, so an
    // activity search sees them too rather than coming back thin.
    const pool =
      category === 'activity'
        ? [...inCategory, ...places.filter((place) => place.category === 'landmark')]
        : inCategory;

    return pool
      .map((place) => ({ place, hit: score(place, query) }))
      .sort((a, b) => b.hit - a.hit || (b.place.rating ?? 0) - (a.place.rating ?? 0))
      .map(({ place }) => toCandidate(place));
  },

  async checkOpen(placeId, isoDate) {
    const place = STUB_BY_ID[placeId];
    // An id the provider does not recognise is not open. It is not a place.
    if (!place) return { open: false, hours: null };
    if (place.closedOn.includes(isoWeekday(isoDate))) return { open: false, hours: null };
    return { open: true, hours: place.hours };
  },

  async placeDetail(placeId) {
    const place = STUB_BY_ID[placeId];
    // An unknown id is not a thin answer, it is no answer, and the caller has
    // to be able to tell those apart.
    if (!place) return null;
    return {
      placeId: place.placeId,
      name: place.name,
      category: place.category,
      area: place.area,
      address: place.address,
      // Phrased as the table holds it. A real provider phrases against today,
      // which is why the sheet fetches this live every time it opens.
      hours: place.hours,
      priceLevel: place.priceLevel,
      rating: place.rating,
      ratingCount: place.ratingCount,
      photoRef: null,
      photoRefs: [],
      // Nothing to credit while there is no photo. The day a real provider
      // supplies one, this carries its licence text verbatim.
      photoAttribution: null,
    };
  },

  async travelTime(fromPlaceId, toPlaceId, mode) {
    const from = STUB_BY_ID[fromPlaceId];
    const to = STUB_BY_ID[toPlaceId];
    if (!from || !to) return null;

    // Distance stands in for the difference in walking time from the centre,
    // with a floor so two places in the same district are not free to reach.
    const walkMinutes = Math.max(6, Math.abs(from.walkFromCentre - to.walkFromCentre));
    if (mode === 'walk') return walkMinutes;
    if (mode === 'drive') return Math.max(5, Math.round(walkMinutes * 0.35));
    return Math.max(8, Math.round(walkMinutes * 0.5) + 5);
  },
};

/**
 * The provider this deployment uses.
 *
 * Read lazily, never at module scope, so a value set after import still takes
 * effect and a missing value is never baked into the bundle. An unknown name
 * falls back to the stub rather than throwing, because a planning session that
 * verifies nothing is a better failure than a route that will not boot.
 */
export function getPlacesProvider(): PlacesProvider {
  const name = process.env.PLACES_PROVIDER?.trim().toLowerCase();
  switch (name) {
    case 'google':
      return googlePlacesProvider;
    case undefined:
    case '':
    case 'stub':
      return stubPlacesProvider;
    default:
      console.warn(`[drift-api] unknown PLACES_PROVIDER "${name}", using the stub`);
      return stubPlacesProvider;
  }
}
