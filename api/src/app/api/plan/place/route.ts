import { requireAuth } from '@/lib/auth';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { getPlacesProvider } from '@/lib/places';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * One place, in full, for the detail sheet.
 *
 * Fetched live on every open and stored nowhere. That is not a caching
 * oversight: a places provider's terms generally permit keeping the id and
 * very little else, so the id is the only field of this that is ever allowed
 * to reach the database, and it reaches it on an accepted item and nowhere
 * else. Adding a cache here would be the change that quietly breaks the
 * licence, so the absence of one is deliberate and worth defending.
 *
 * Deliberately not scoped to a trip. A place is a public fact rather than
 * something a user owns, and the sheet can be opened from any session, so
 * requiring a tripId would only be ceremony. The bearer token still gates it.
 *
 * Not `placeDetail` returning null being a 500: an id the provider does not
 * recognise is a 404, because the honest answer is that there is no such
 * place rather than that something broke.
 */
export async function GET(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const placeId = new URL(request.url).searchParams.get('placeId')?.trim();
  if (!placeId) return badRequest(new Error('placeId is required'));

  try {
    const place = await getPlacesProvider().placeDetail(placeId);
    if (!place) return notFound('Place');
    return ok({ place });
  } catch (error) {
    return serverError(error);
  }
}
