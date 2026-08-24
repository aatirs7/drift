import { requireAuth } from '@/lib/auth';
import { badRequest, ok, serverError } from '@/lib/http';
import { cachedHeroPhotos } from '@/lib/photoCache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_COUNT = 1;
const MAX_COUNT = 8;

/**
 * Photos of a destination.
 *
 * Home rotates through these so a trip is not represented by one frozen
 * picture forever. The client cannot do this lookup itself: the Unsplash key
 * is server side only and must stay that way.
 *
 * No download ping happens here. Reading a photo is not using it, and pinging
 * for every photo in a set the user will only ever see one of would overcount
 * the photographer's downloads. POST /photos/used is what reports the one that
 * actually reaches the screen.
 *
 * Results are cached server side for a day. See photoCache.ts: the Unsplash
 * quota is shared across every install, so this cannot be left per request.
 */
export async function GET(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const city = searchParams.get('city')?.trim();
  const country = searchParams.get('country')?.trim();

  if (!city || !country) {
    return badRequest(new Error('city and country are both required'));
  }

  const requested = Number(searchParams.get('count') ?? DEFAULT_COUNT);
  const count = Number.isFinite(requested)
    ? Math.max(1, Math.min(Math.trunc(requested), MAX_COUNT))
    : DEFAULT_COUNT;

  try {
    const photos = await cachedHeroPhotos(city, country, count);
    // `photo` is kept alongside so a caller that only wants one does not have
    // to reach into an array.
    return ok({ photos, photo: photos[0] ?? null });
  } catch (error) {
    return serverError(error);
  }
}
