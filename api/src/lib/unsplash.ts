/**
 * Unsplash hero photo lookup.
 *
 * Three rules from the Unsplash API guidelines are load bearing here, because
 * production access (1000 requests per hour instead of 50) is granted only if
 * the app follows them:
 *
 * 1. Hotlink. We store and serve Unsplash's own image URL. We never rehost or
 *    proxy the file.
 * 2. Trigger a download. When a photo is actually put to use we ping the
 *    photo's download endpoint. This is what credits the photographer, and it
 *    does not itself return an image.
 * 3. Attribute. The photographer's name and Unsplash both have to be shown and
 *    linked, with UTM parameters, wherever the photo appears. The author name
 *    and profile URL are stored on the trip so the client always has them.
 *
 * The key is server side only. It must never be bundled into the mobile app.
 */

const BASE = 'https://api.unsplash.com';
const UTM = 'utm_source=drift&utm_medium=referral';

export type HeroPhoto = {
  photoId: string;
  imageUrl: string;
  authorName: string;
  authorUrl: string;
};

function accessKey(): string | null {
  return process.env.UNSPLASH_ACCESS_KEY ?? null;
}

type SearchResponse = {
  results?: Array<{
    id?: string;
    urls?: { raw?: string; full?: string; regular?: string };
    links?: { download_location?: string };
    user?: { name?: string; username?: string };
  }>;
};

type FindOptions = {
  /**
   * Whether to ping the download endpoint. True when the photo is actually
   * being put on a trip. False for the preview behind the trip creation flow,
   * where the photo is only being looked at and may never be used. Pinging for
   * a preview would overcount downloads, which is exactly what guideline 2
   * exists to prevent.
   */
  ping?: boolean;
};

/**
 * Finds a moody landscape photo for a destination.
 *
 * Returns null rather than throwing when the key is missing, the search comes
 * back empty, or Unsplash is unreachable. A trip without a hero photo is a
 * cosmetic gap, never a failed request.
 */
export async function findHeroPhoto(
  city: string,
  country: string,
  { ping = true }: FindOptions = {}
): Promise<HeroPhoto | null> {
  const key = accessKey();
  if (!key) return null;

  // Unsplash's default results for a city are bright daytime tourist shots,
  // which do not survive the app's dark treatment. `color=black` restricts to
  // dark toned photos, and the query words push further that way. The
  // unfiltered search is only a fallback for destinations with thin coverage.
  const photo =
    (await search(key, `${city} ${country} night dusk moody`, 'black')) ??
    (await search(key, `${city} ${country} landscape`, 'black')) ??
    (await search(key, `${city} ${country} landscape`, null));

  if (!photo) return null;
  const photoId = photo?.id;
  const username = photo?.user?.username;
  // `raw` lets us request an exact size. The app hero is portrait at 1170 wide.
  const raw = photo?.urls?.raw;
  const imageUrl = raw
    ? `${raw}&w=1170&h=1400&fit=crop&q=80`
    : (photo?.urls?.regular ?? null);

  if (!photoId || !imageUrl || !username) return null;

  // Fire and forget. A failed ping must not fail the trip creation.
  const downloadLocation = photo?.links?.download_location;
  if (ping && downloadLocation) void triggerDownload(downloadLocation);

  return {
    photoId,
    imageUrl,
    authorName: photo?.user?.name ?? username,
    authorUrl: `https://unsplash.com/@${username}?${UTM}`,
  };
}

type Photo = NonNullable<SearchResponse['results']>[number];

/** One search. Returns the first result, or null when there is nothing usable. */
async function search(key: string, query: string, color: string | null): Promise<Photo | null> {
  const params = new URLSearchParams({
    query,
    orientation: 'portrait',
    content_filter: 'high',
    per_page: '1',
  });
  if (color) params.set('color', color);

  try {
    const response = await fetch(`${BASE}/search/photos?${params}`, {
      headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
      // The URL is cached on the trip row, so this runs once per destination.
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as SearchResponse;
    return payload.results?.[0] ?? null;
  } catch {
    return null;
  }
}

/** Credits the photographer. Required by the guidelines whenever a photo is used. */
async function triggerDownload(downloadLocation: string): Promise<void> {
  const key = accessKey();
  if (!key) return;
  try {
    await fetch(downloadLocation, {
      headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
      cache: 'no-store',
    });
  } catch {
    // Best effort. Nothing downstream depends on it.
  }
}

/** The link that has to sit next to any displayed photo. */
export const UNSPLASH_CREDIT_URL = `https://unsplash.com/?${UTM}`;
